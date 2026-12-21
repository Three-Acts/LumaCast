import type { SiteAnalytics } from "@three-acts/sdk/content";
import { analyticsEvent, formConversions, type FormConversion } from "./analytics-events";

type Provider = Exclude<SiteAnalytics["provider"], "fathom">;
type Consent = "granted" | "denied";
type Tracker = {
  pageView(record: () => boolean): void;
  conversion(name: FormConversion): void;
  revoke(): void;
};

const supportedProviders = new Set<string>(["plausible", "ga4"]);
const privatePaths = new Set(["account", "cart", "checkout", "sign-in", "sign-up", "reset-password"]);

type AnalyticsWindow = Window & {
  threeActsGtagLayer?: IArguments[];
};

/** Keep identifiers in query strings, fragments and account/checkout routes out of analytics. */
export function analyticsPageUrl(location: URL): string | null {
  if (location.protocol !== "https:" && location.protocol !== "http:") return null;
  try {
    const section = decodeURIComponent(location.pathname).replaceAll("\\", "/").split("/").filter(Boolean)[0]?.toLowerCase();
    return section && privatePaths.has(section) ? null : location.origin + location.pathname;
  } catch {
    return null;
  }
}

function appendScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.async = true;
    script.src = src;
    script.referrerPolicy = "no-referrer";
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => {
      script.remove();
      reject(new Error("Analytics script could not be loaded."));
    }, { once: true });
    document.head.append(script);
  });
}

function plausibleTracker(id: string, pageUrl: string): Tracker {
  function send(name: string) {
    void fetch("https://plausible.io/api/event", {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({ domain: id, name, url: pageUrl }),
      credentials: "omit",
      referrerPolicy: "no-referrer",
      keepalive: true
    }).catch(() => {});
  }

  return {
    pageView: (record) => {
      if (record()) send("pageview");
    },
    conversion: (name) => send(formConversions[name]),
    revoke: () => {}
  };
}

let ga4Load: Promise<void> | undefined;

function ga4Tracker(id: string, pageUrl: string, browser: AnalyticsWindow, isAllowed: () => boolean): Tracker {
  const disabledKey = `ga-disable-${id}` as const;
  const layer = browser.threeActsGtagLayer ??= [];
  Reflect.set(browser, disabledKey, false);

  function send(...values: unknown[]) {
    // Google Tag Manager consumes an Arguments record, as in its required snippet.
    // eslint-disable-next-line prefer-rest-params
    if (values.length) layer.push(arguments);
  }

  function sendConsent(command: "default" | "update", consent: Consent) {
    send("consent", command, {
      analytics_storage: consent,
      ad_storage: "denied",
      ad_user_data: "denied",
      ad_personalization: "denied"
    });
  }

  // A new grant can reuse a pending or loaded tag, even after the page view was recorded.
  if (ga4Load) sendConsent("update", "granted");

  function loadTag() {
    if (!ga4Load) {
      sendConsent("default", "granted");
      send("js", new Date());
      send("config", id, {
        send_page_view: false,
        page_location: pageUrl,
        page_referrer: "",
        ignore_referrer: true,
        allow_google_signals: false,
        allow_ad_personalization_signals: false
      });
      ga4Load = appendScript(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}&l=threeActsGtagLayer`)
        .catch((error: unknown) => {
          ga4Load = undefined;
          layer.splice(0);
          throw error;
        });
    }
    return ga4Load;
  }

  const params = { page_location: pageUrl, page_referrer: "", send_to: id };
  function sendEvent(name: string, record: () => boolean) {
    if (!isAllowed()) return;
    void loadTag().then(() => {
      if (isAllowed() && record()) send("event", name, params);
    }).catch(() => {});
  }

  return {
    pageView: (record) => sendEvent("page_view", record),
    conversion: (name) => sendEvent(name, () => true),
    revoke: () => {
      Reflect.set(browser, disabledKey, true);
      if (ga4Load) sendConsent("update", "denied");
    }
  };
}

function trackerFor(provider: Provider, id: string, pageUrl: string, isAllowed: () => boolean): Tracker {
  const browser = window as AnalyticsWindow;
  switch (provider) {
    case "ga4":
      return ga4Tracker(id, pageUrl, browser, isAllowed);
    case "plausible":
      return plausibleTracker(id, pageUrl);
  }
}

function getConsent(key: string): Consent | null {
  try {
    const value = localStorage.getItem(key);
    return value === "granted" || value === "denied" ? value : null;
  } catch {
    return null;
  }
}

export function setupAnalytics(root: HTMLElement): void {
  const { provider, analyticsId, openPreferences } = root.dataset;
  const details = root.querySelector<HTMLDetailsElement>("details");
  const status = root.querySelector<HTMLElement>("[data-analytics-status]");
  const grant = root.querySelector<HTMLButtonElement>("[data-analytics-grant]");
  const deny = root.querySelector<HTMLButtonElement>("[data-analytics-deny]");
  if (!provider || !supportedProviders.has(provider) || !analyticsId || !details || !status || !grant || !deny) return;

  const key = `three-acts:analytics:v1:${provider}:${analyticsId}`;
  const pageUrl = analyticsPageUrl(new URL(location.href));
  let consent = getConsent(key);
  let tracker: Tracker | undefined;
  let revision = 0;
  let recordedPageView = false;

  const applyConsent = (saved = true) => {
    const granted = consent === "granted";
    const message = granted ? "Analytics is allowed." : "Analytics is off.";
    status.textContent = saved ? message : `${message} This choice applies only to this page. Reloading may restore your previous choice.`;
    deny.textContent = granted ? "Turn off analytics" : "Keep off";

    if (!granted) {
      revision++;
      tracker?.revoke();
      tracker = undefined;
      return;
    }
    if (!tracker && pageUrl) {
      const activeRevision = ++revision;
      tracker = trackerFor(provider as Provider, analyticsId, pageUrl, () => consent === "granted" && activeRevision === revision);
    }
    if (!recordedPageView) {
      tracker?.pageView(() => {
        if (recordedPageView) return false;
        recordedPageView = true;
        return true;
      });
    }
  };

  function choose(value: Consent) {
    consent = value;
    let saved = true;
    try {
      localStorage.setItem(key, value);
    } catch {
      saved = false;
    }
    applyConsent(saved);
  }

  window.addEventListener(analyticsEvent, (event) => {
    const name = (event as CustomEvent<unknown>).detail;
    if (typeof name === "string" && Object.hasOwn(formConversions, name)) tracker?.conversion(name as FormConversion);
  });
  window.addEventListener("storage", (event) => {
    if (event.key !== key && event.key !== null) return;
    consent = getConsent(key);
    applyConsent();
  });
  grant.addEventListener("click", () => choose("granted"));
  deny.addEventListener("click", () => choose("denied"));

  root.hidden = false;
  details.open = consent === null && openPreferences === "true";
  applyConsent();
}
