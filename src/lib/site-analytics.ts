import { ANALYTICS_EVENTS } from "@three-acts/sdk/analytics";
import type { SiteAnalytics } from "@three-acts/sdk/content";
import text from "../text/analytics.json";
import { analyticsPageUrl, observePage, type EventParams, type Recording } from "./analytics-events";
import { followVisit, forgetVisit } from "./visit-source";

type Consent = "granted" | "denied";
type Page = { url: string; campaign: string; referrer: string };
type Tracker = {
  /** Resolves when events can be sent. Rejects if the provider's script did not load, so a later event tries again. */
  ready(): Promise<void> | void;
  send(name: string, params: EventParams): void;
  revoke(): void;
};

type AnalyticsWindow = Window & {
  threeActsGtagLayer?: unknown[];
  dataLayer?: unknown[];
  fathom?: {
    trackPageview(options: { url: string; referrer: string }): void;
    trackEvent(name: string): void;
  };
};

// Where a visit came from. Any other part of a query could identify someone.
// Ad click IDs stay allowed: without them visits from paid ads would go uncounted.
const campaignTags = new Set(["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "utm_id", "gclid", "gad_source", "gad_campaignid", "gbraid", "wbraid", "msclkid", "fbclid"]);

/** Where the visitor came from. Opening their own language replaces the page they arrived at, so that move keeps it (visitor-language.js). */
function arrivedFrom(): string {
  const key = "three-acts:arrived-from";
  try {
    const kept = sessionStorage.getItem(key);
    sessionStorage.removeItem(key);
    return kept ?? document.referrer;
  } catch {
    return document.referrer;
  }
}

/** The page being visited, with the site and campaign it was reached from. */
function currentPage(): Page | null {
  const url = analyticsPageUrl(new URL(location.href));
  if (!url) return null;
  const tags = new URLSearchParams([...new URLSearchParams(location.search)].filter(([key]) => campaignTags.has(key))).toString();
  const from = arrivedFrom();
  // An app, such as Gmail on Android, has no web address.
  const referrer = /^https?:/.test(from) && URL.canParse(from) ? new URL(from).origin : "";
  return { url, campaign: tags && `?${tags}`, referrer: referrer === location.origin ? "" : referrer };
}

const scripts = new Map<string, Promise<void>>();

/** Loads a provider's script once per page, and again only after it failed. */
function loadScript(src: string, data: Record<string, string> = {}): Promise<void> {
  const loading = scripts.get(src) ?? new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    script.referrerPolicy = "no-referrer";
    for (const [name, value] of Object.entries(data)) script.dataset[name] = value;
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => {
      script.remove();
      scripts.delete(src);
      reject(new Error("Analytics script could not be loaded."));
    }, { once: true });
    document.head.append(script);
  });
  scripts.set(src, loading);
  return loading;
}

const labels = new Map(ANALYTICS_EVENTS.map(({ name, label }) => [name, label]));
const labelFor = (name: string) => labels.get(name as (typeof ANALYTICS_EVENTS)[number]["name"]) ?? name;

function plausibleTracker(id: string, page: Page): Tracker {
  return {
    ready: () => {},
    send(name, props) {
      void fetch("https://plausible.io/api/event", {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({
          domain: id, name: name === "page_view" ? "pageview" : labelFor(name), url: page.url + page.campaign, referrer: page.referrer,
          ...(Object.keys(props).length && { props })
        }),
        credentials: "omit",
        referrerPolicy: "no-referrer",
        keepalive: true
      }).catch(() => {});
    },
    revoke: () => {}
  };
}

/** Every detail an event has had on this page. */
const eventKeys = new Set(["percent_scrolled", "link_text", "link_url", "outbound", "link_area", "content_type", "content_id"]);

/** Google Analytics takes events directly. Tag Manager finds them in the data layer, where its container decides what happens next. */
function googleTracker(provider: "ga4" | "gtm", id: string, page: Page, browser: AnalyticsWindow): Tracker {
  const disabled = `ga-disable-${id}`;
  // Tag Manager's own name for its layer, so a container's usual setup works.
  const layer: unknown[] = provider === "gtm" ? browser.dataLayer ??= [] : browser.threeActsGtagLayer ??= [];
  const address = { page_location: page.url + page.campaign, page_referrer: page.referrer };
  const script = "https://www.googletagmanager.com/" +
    (provider === "gtm" ? `gtm.js?id=${encodeURIComponent(id)}` : `gtag/js?id=${encodeURIComponent(id)}&l=threeActsGtagLayer`);

  function command(...values: unknown[]) {
    // Google's scripts consume an Arguments record, as in their required snippet.
    // eslint-disable-next-line prefer-rest-params
    if (values.length) layer.push(arguments);
  }
  const consent = (action: "default" | "update", choice: Consent) => command("consent", action, {
    analytics_storage: choice, ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied"
  });

  async function load() {
    const start = layer.length;
    if (!scripts.has(script)) {
      consent("default", "granted");
      if (provider === "gtm") {
        layer.push({ "gtm.start": Date.now(), event: "gtm.js" });
      } else {
        command("js", new Date());
        command("config", id, { ...address, send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false });
      }
    }
    await loadScript(script).catch((error: unknown) => {
      layer.splice(start);
      throw error;
    });
  }

  Reflect.set(browser, disabled, false);
  // A new grant can reuse a pending or loaded tag, even after the page view was recorded.
  if (scripts.has(script)) consent("update", "granted");
  return {
    ready: load,
    send(name, params) {
      if (provider === "ga4") command("event", name, { ...params, ...address, send_to: id });
      // The data layer keeps earlier values, so each event clears the ones it doesn't use.
      else {
        layer.push({ event: name, ...Object.fromEntries([...eventKeys].map((key) => [key, undefined])), ...params, ...address });
        for (const key of Object.keys(params)) eventKeys.add(key);
      }
    },
    revoke() {
      Reflect.set(browser, disabled, true);
      if (scripts.has(script)) consent("update", "denied");
    }
  };
}

// Fathom's own opt-out. Its script checks this before every request, including the one sent on leaving a page.
const fathomBlock = "blockFathomTracking";
const withdrawn = "consent-withdrawn";

// Fathom's script reads the address itself, including search terms and names, with no option to turn that off.
const hasOnlyCampaignTags = () => [...new URLSearchParams(location.search).keys()].every((key) => campaignTags.has(key));

function blockFathom(blocked: boolean) {
  try {
    const current = localStorage.getItem(fathomBlock);
    // Leave a block the visitor set through Fathom itself in place.
    if (blocked && !current) localStorage.setItem(fathomBlock, withdrawn);
    else if (!blocked && current === withdrawn) localStorage.removeItem(fathomBlock);
  } catch {
    // Without storage the template still stops its own events.
  }
}

function fathomTracker(id: string, page: Page, browser: AnalyticsWindow): Tracker {
  blockFathom(false);
  return {
    ready: async () => {
      if (!hasOnlyCampaignTags()) throw new Error("The address could identify the visitor.");
      await loadScript("https://cdn.usefathom.com/script.js", { site: id, auto: "false" });
    },
    send(name, { percent_scrolled: depth, content_id: form }) {
      if (!hasOnlyCampaignTags()) return;
      if (name === "page_view") browser.fathom?.trackPageview({ url: page.url, referrer: page.referrer });
      // Fathom's events have a name and nothing else.
      else browser.fathom?.trackEvent([labelFor(name), depth && `${depth}%`, form].filter(Boolean).join(" "));
    },
    revoke: () => blockFathom(true)
  };
}

function trackerFor(provider: SiteAnalytics["provider"], id: string, page: Page): Tracker {
  if (provider === "plausible") return plausibleTracker(id, page);
  return provider === "fathom" ? fathomTracker(id, page, window) : googleTracker(provider, id, page, window);
}

function storedConsent(key: string): Consent | null {
  try {
    const value = localStorage.getItem(key);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

/** `rememberVisit` keeps what brought the visitor for a form, booking or order. A website without any has no use for it. */
export function setupAnalytics(root: HTMLElement, { rememberVisit = true } = {}): void {
  const { provider, analyticsId: id, consent: mode } = root.dataset as { provider: SiteAnalytics["provider"]; analyticsId: string; consent: SiteAnalytics["consent"] };
  const part = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!;
  const details = part<HTMLDetailsElement>("details");
  const status = part("[data-analytics-status]");
  const grant = part<HTMLButtonElement>("[data-analytics-grant]");
  const deny = part<HTMLButtonElement>("[data-analytics-deny]");

  const key = `three-acts:analytics:v1:${provider}:${id}`;
  const page = currentPage();
  let choice = storedConsent(key);
  let tracker: Tracker | undefined;
  let recordedPageView = false;
  let following = false;
  // Someone who has not chosen is only recorded on a site that doesn't ask, and never against their browser's own signal.
  const allowed = () => choice ? choice === "granted" : mode === "always" && !(navigator as { globalPrivacyControl?: boolean }).globalPrivacyControl;

  // Read when a form is sent (withRecording). Left out while the script loads, when nobody can say yet.
  function report(recording?: Recording) {
    if (recording) root.dataset.recording = recording;
    else delete root.dataset.recording;
  }

  // Some ad blockers swap Google's script for an empty one, which loads without an error but never sets Google's own global.
  const loaded = (): Recording => provider !== "fathom" && provider !== "plausible" && !("google_tag_manager" in window) ? "blocked" : "recorded";

  function record(name: string, params: EventParams = {}): boolean {
    const current = tracker;
    if (!current) return false;
    void (async () => {
      const loading = current.ready();
      if (loading) await loading;
      // The choice may have changed while the script was loading.
      if (tracker !== current) return;
      report(loaded());
      if (name === "page_view" && recordedPageView) return;
      if (name === "page_view") recordedPageView = true;
      current.send(name, params);
    })().catch(() => {
      // Keep a retry available if the script failed after the choice was saved.
      if (tracker !== current) return;
      grant.disabled = false;
      report("blocked");
    });
    return true;
  }

  /** Beside the provider and without it, so it also works where the provider's script is blocked. */
  function follow(granted: boolean, firstAnswer: boolean) {
    if (!rememberVisit) return;
    if (!granted) forgetVisit();
    else if (!following) followVisit(page?.referrer ?? "", { earlier: firstAnswer });
    following = granted;
  }

  function apply(saved = true, firstAnswer = false) {
    const granted = allowed();
    follow(granted, firstAnswer);
    const message = granted ? text.allowed : text.off;
    status.textContent = saved ? message : `${message} ${text.thisPageOnly}`;
    deny.textContent = granted ? text.turnOff : text.deny;
    grant.disabled = granted && saved;
    if (!granted) {
      tracker?.revoke();
      tracker = undefined;
      report(choice || mode === "always" ? "refused" : page ? "unanswered" : "unrecorded");
    } else if (!page) {
      report("unrecorded");
    } else {
      // Once the page view is recorded the script is there, also after a withdrawal.
      if (!tracker) report(recordedPageView ? loaded() : undefined);
      tracker ??= trackerFor(provider, id, page);
      if (!recordedPageView) record("page_view");
    }
  }

  function choose(value: Consent) {
    const firstAnswer = !choice;
    choice = value;
    let saved = true;
    try {
      localStorage.setItem(key, value);
    } catch {
      saved = false;
    }
    if (root.hasAttribute("data-asking")) {
      root.removeAttribute("data-asking");
      if (saved) {
        // The buttons are gone, so the keyboard continues from where the choice can be changed.
        details.open = false;
        part("summary").focus({ preventScroll: true });
      }
    }
    apply(saved, firstAnswer);
  }

  /** On another page or in another tab, so this page needn't ask anymore. */
  function answeredElsewhere(value: Consent | null) {
    choice = value;
    if (!value || !root.hasAttribute("data-asking")) return;
    root.removeAttribute("data-asking");
    details.open = false;
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== null) return;
    answeredElsewhere(storedConsent(key));
    apply();
  });
  // Going back can show a page as it was left, which may be before the visitor changed their mind.
  window.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    answeredElsewhere(storedConsent(key) ?? choice);
    following = allowed();
    apply();
    if (following && rememberVisit) followVisit(page?.referrer ?? "", { shownAgain: true });
  });
  grant.addEventListener("click", () => choose("granted"));
  deny.addEventListener("click", () => choose("denied"));

  root.hidden = false;
  // Pages that record nothing, such as the checkout, don't ask either.
  if (mode === "ask" && !choice && page) {
    root.toggleAttribute("data-asking", true);
    details.open = true;
  }
  apply();
  if (page) observePage(record);
}
