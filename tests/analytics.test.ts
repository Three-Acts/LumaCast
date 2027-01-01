import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { analyticsPageUrl, formSubmitted, withRecording } from "../src/lib/analytics-events";
import { setupAnalytics } from "../src/lib/site-analytics";

const origin = "https://example.com";
const settle = () => new Promise<void>((resolve) => setImmediate(resolve));

test("analytics excludes private routes, URL parameters, fragments and malformed paths", () => {
  assert.equal(analyticsPageUrl(new URL(`${origin}/about?email=private@example.com#user-details`)), `${origin}/about`);
  for (const path of ["/account", "/%61ccount", "/Account/details", "/checkout", "/checkout/complete", "/cart", "/sign-in", "/sign-up", "/reset-password", "/%7"]) {
    assert.equal(analyticsPageUrl(new URL(origin + path)), null, path);
  }
  assert.equal(analyticsPageUrl(new URL("file:///about")), null);
  // Every language, whichever one this page is in, and pages a website adds itself.
  for (const path of ["/zu/account", "/pt-BR/checkout/complete", "/services/trauma", "/fr/services/trauma/more"]) {
    assert.equal(analyticsPageUrl(new URL(origin + path), ["account", "checkout", "services/trauma"]), null, path);
  }
  for (const path of ["/", "/accounting", "/services", "/shop/cart-covers"]) assert.equal(analyticsPageUrl(new URL(origin + path)), origin + path);
});

function preferences(t: TestContext, provider: "ga4" | "gtm" | "plausible" | "fathom", remembered?: string, path = "/about", { consent = "ask", signal = false, arrivedFrom = "", id = "" } = {}) {
  // A script loads once per page, and the tests share one page, so a test that watches it load brings its own ID.
  const analyticsId = id || { ga4: "G-TEST", gtm: "GTM-TEST", plausible: "example.com", fathom: "ABCDEFGH" }[provider];
  const key = `three-acts:analytics:v1:${provider}:${analyticsId}`;
  const browser = Object.assign(new EventTarget(), { google_tag_manager: {} }) as EventTarget & { google_tag_manager?: object; threeActsGtagLayer?: IArguments[]; dataLayer?: (IArguments | Record<string, unknown>)[]; "ga-disable-G-TEST"?: boolean; fathom?: unknown };
  const scripts: (EventTarget & { src?: string; dataset?: Record<string, string> })[] = [];
  const other = new Map<string, string>();
  const posts: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    posts.push(JSON.parse(String(init.body)).name);
    return new Response();
  });
  const storage = {
    value: remembered ?? null,
    blocked: false,
    getItem: (name: string) => name === key ? storage.value : other.get(name) ?? null,
    setItem(name: string, value: string) {
      if (this.blocked) throw new Error("Storage unavailable");
      if (name === key) this.value = value;
      else other.set(name, value);
    },
    removeItem: (name: string) => { other.delete(name); }
  };
  if (arrivedFrom) other.set("three-acts:arrived-from", arrivedFrom);
  const globals = {
    window: browser, localStorage: storage, sessionStorage: storage, location: new URL(path, origin),
    navigator: { globalPrivacyControl: signal },
    document: {
      referrer: "https://news.example/story?reader=ada", addEventListener() {},
      createElement: () => Object.assign(new EventTarget(), { dataset: {}, remove() {} }),
      head: { append: (script: EventTarget) => scripts.push(script) }
    }
  };
  for (const [name, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original);
      else Reflect.deleteProperty(globalThis, name);
    });
  }

  const details = { open: false };
  const attributes = new Set<string>();
  let focused = 0;
  const status = { textContent: "" };
  const grant = Object.assign(new EventTarget(), { disabled: false });
  const deny = Object.assign(new EventTarget(), { textContent: "" });
  const elements: Record<string, unknown> = {
    details, summary: { focus: () => { focused += 1; } }, "[data-analytics-status]": status, "[data-analytics-grant]": grant, "[data-analytics-deny]": deny
  };
  const dataset: Record<string, string> = { provider, analyticsId, consent };
  Object.assign(globals.document, { querySelector: () => ({ dataset }) });
  setupAnalytics({
    dataset,
    hasAttribute: (name: string) => attributes.has(name),
    toggleAttribute: (name: string) => attributes.add(name),
    removeAttribute: (name: string) => attributes.delete(name),
    querySelector: (selector: string) => elements[selector]
  } as unknown as HTMLElement);

  return {
    browser, scripts, storage, other, posts, status, details, deny, asking: () => attributes.has("data-asking"), focused: () => focused,
    /** What a form sent now would say. */
    recording: () => new URL(withRecording("/forms/submit"), origin).searchParams.get("analytics"),
    grantDisabled: () => grant.disabled,
    grant: () => !grant.disabled && grant.dispatchEvent(new Event("click")),
    withdraw: () => deny.dispatchEvent(new Event("click")),
    submit: (form = "newsletter") => browser.dispatchEvent(new CustomEvent(formSubmitted, { detail: form })),
    sync(value: string | null, changedKey: string | null = key) {
      if (changedKey === key || changedKey === null) storage.value = value;
      browser.dispatchEvent(Object.assign(new Event("storage"), { key: changedKey }));
    },
    commands: () => (browser.threeActsGtagLayer ?? []).map((args) => Array.from(args))
  };
}

test("GA4 withdrawal and re-grant update both signals without replaying delayed conversions", async (t) => {
  const page = preferences(t, "ga4");
  const disabled = () => page.browser["ga-disable-G-TEST"];
  const consent = (analytics_storage: string) => ({
    analytics_storage, ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied"
  });
  const events = () => page.commands().filter(([kind]) => kind === "event").map(([, name]) => name);
  assert.equal(page.details.open, true);
  page.withdraw();
  page.submit();
  assert.equal(page.browser.threeActsGtagLayer, undefined);
  assert.equal(page.scripts.length, 0);

  page.grant();
  page.scripts[0].dispatchEvent(new Event("error"));
  await settle();
  assert.deepEqual(page.commands(), []);
  page.grant();
  page.submit();
  assert.deepEqual(page.commands()[0], ["consent", "default", consent("granted")]);
  assert.equal(page.deny.textContent, "Turn off");
  page.withdraw();
  page.withdraw();
  page.submit();
  assert.equal(disabled(), true);
  assert.equal(page.storage.value, "denied");
  assert.equal(page.status.textContent, "Analytics is off.");
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("denied")]);

  page.sync("granted");
  page.grant();
  assert.equal(disabled(), false);
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("granted")]);
  assert.deepEqual(page.commands().map(([kind]) => kind), ["consent", "js", "config", "consent", "consent"]);
  page.scripts[1].dispatchEvent(new Event("load"));
  await settle();
  assert.deepEqual(events(), ["page_view"]);

  page.sync("denied");
  page.submit();
  assert.equal(disabled(), true);
  assert.equal(page.deny.textContent, "Don’t allow");
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("denied")]);
  page.grant();
  assert.equal(disabled(), false);
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("granted")]);
  page.submit();
  await settle();
  assert.equal(page.scripts.length, 2);
  assert.deepEqual(events(), ["page_view", "form_submit", "newsletter_signup_requested"]);
  page.sync(null, null);
  assert.equal(disabled(), true);
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("denied")]);
});

test("a failed save still turns off Plausible locally and a retry saves the withdrawal", (t) => {
  const page = preferences(t, "plausible", "granted");
  assert.equal(page.details.open, false);
  page.storage.blocked = true;
  page.withdraw();
  page.sync("granted", "three-acts:analytics:v1:plausible:another.example");
  page.submit();
  assert.equal(page.storage.value, "granted");
  assert.equal(page.status.textContent, "Analytics is off. This choice applies only to this page. Reloading may restore your previous choice.");
  page.storage.blocked = false;
  page.withdraw();
  assert.equal(page.storage.value, "denied");
  assert.equal(page.status.textContent, "Analytics is off.");
  page.sync("granted");
  page.submit();
  page.sync("unknown");
  page.submit();
  page.sync("granted");
  page.sync(null);
  page.submit();
  assert.equal(page.details.open, false);
  assert.deepEqual(page.posts, ["pageview", "Form submit", "Newsletter signup requested"]);
});

test("remembering a grant never loads a tag on a private route", (t) => {
  const page = preferences(t, "ga4", "granted", "/account");
  page.submit();
  assert.equal(page.scripts.length, 0);
  assert.equal(page.browser.threeActsGtagLayer, undefined);
});

test("the first-visit prompt stays until answered and withdrawal stops conversions", t => {
  const page = preferences(t, "plausible", undefined, "/about?private=yes");
  const submit = () => page.submit("contact");
  assert.equal(page.details.open && page.asking(), true);
  submit();
  assert.deepEqual(page.posts, []);
  page.withdraw();
  submit();
  assert.deepEqual(page.posts, []);
  assert.equal(page.details.open || page.asking(), false);
  assert.equal(page.focused(), 1, "the keyboard continues from where the choice can be changed");
  page.storage.blocked = true;
  page.grant();
  assert.equal(page.grantDisabled(), false);
  page.storage.blocked = false;
  page.grant();
  assert.equal(page.grantDisabled(), true);
  submit();
  assert.deepEqual(page.posts, ["pageview", "Form submit", "Contact submitted"]);
  page.withdraw();
  assert.equal(page.grantDisabled(), false);
  submit();
  assert.deepEqual(page.posts, ["pageview", "Form submit", "Contact submitted"]);
  assert.equal(page.storage.value, "denied");
});

test("Fathom loads only after a grant, sends clean page views and conversions, and stops its own requests on withdrawal", async (t) => {
  const page = preferences(t, "fathom", undefined, "/about?utm_source=news&gad_source=1&gad_campaignid=12&gbraid=x&gclid=abc");
  const block = () => page.other.get("blockFathomTracking");
  const sent: unknown[] = [];
  page.browser.fathom = {
    trackPageview: (options: unknown) => sent.push(options),
    trackEvent: (name: string) => sent.push(name)
  };
  page.submit();
  assert.equal(page.scripts.length, 0);

  page.grant();
  page.scripts[0].dispatchEvent(new Event("error"));
  await settle();
  page.grant();
  assert.equal(page.scripts.length, 2);
  assert.equal(page.scripts[1].src, "https://cdn.usefathom.com/script.js");
  assert.deepEqual(page.scripts[1].dataset, { site: "ABCDEFGH", auto: "false" });
  page.scripts[1].dispatchEvent(new Event("load"));
  await settle();
  page.submit("contact");
  await settle();
  assert.deepEqual(sent, [{ url: `${origin}/about`, referrer: "https://news.example" }, "Form submit contact", "Contact submitted"]);

  // Fathom checks this key before the request it sends on leaving a page.
  page.withdraw();
  assert.ok(block());
  page.submit();
  page.grant();
  assert.equal(block(), undefined);
  await settle();
  assert.equal(sent.length, 3);

  page.other.set("blockFathomTracking", "true");
  page.withdraw();
  page.grant();
  assert.equal(block(), "true", "a visitor's own Fathom opt-out survives");
});

test("Fathom never loads or reports while the address carries anything but campaign tags", async (t) => {
  for (const query of ["name=Ada", "q=private", "gclid=abc&name=Ada", "utm_source=news&s=term", "%6eame=Ada", "email=a@example.com"]) {
    await t.test(query, async (t) => {
      const page = preferences(t, "fathom", "granted", "/about?" + query);
      const sent: unknown[] = [];
      page.browser.fathom = { trackPageview: () => sent.push("page"), trackEvent: (name: string) => sent.push(name) };
      page.submit();
      await settle();
      assert.equal(page.scripts.length, 0);
      assert.deepEqual(sent, []);
    });
  }
  await t.test("added after loading", async (t) => {
    const page = preferences(t, "fathom", "granted", "/about");
    const sent: unknown[] = [];
    page.browser.fathom = { trackPageview: () => sent.push("page"), trackEvent: (name: string) => sent.push(name) };
    // The script is loaded once per browser page, so an earlier test may have loaded it.
    page.scripts[0]?.dispatchEvent(new Event("load"));
    await settle();
    assert.deepEqual(sent, ["page"]);
    location.search = "?q=private";
    page.submit();
    await settle();
    assert.deepEqual(sent, ["page"]);
  });
});

test("a site that doesn't ask records at once until someone turns it off", async (t) => {
  const always = { consent: "always" };
  const page = preferences(t, "plausible", undefined, "/about", always);
  assert.equal(page.asking() || page.details.open, false);
  await settle();
  assert.deepEqual(page.posts, ["pageview"]);
  page.withdraw();
  page.submit();
  assert.deepEqual(page.posts, ["pageview"]);
  assert.equal(page.storage.value, "denied");
});

for (const [name, remembered, signal] of [["refused before", "denied", false], ["sends a Global Privacy Control signal", undefined, true]] as const) {
  test(`a site that doesn't ask records nobody who ${name}`, async (t) => {
    const page = preferences(t, "plausible", remembered, "/about", { consent: "always", signal });
    page.submit();
    assert.deepEqual(page.posts, []);
    assert.equal(page.status.textContent, "Analytics is off.");
    // The person's own later choice counts for more than the signal.
    page.grant();
    await settle();
    assert.deepEqual(page.posts, ["pageview"]);
  });
}

test("Tag Manager receives consent first, then each event with clean addresses and no leftovers", async (t) => {
  const page = preferences(t, "gtm", undefined, "/about?utm_source=news&email=ada@example.com");
  assert.equal(page.browser.dataLayer, undefined);
  assert.equal(page.scripts.length, 0);
  page.grant();
  assert.equal(page.scripts[0].src, "https://www.googletagmanager.com/gtm.js?id=GTM-TEST");
  page.scripts[0].dispatchEvent(new Event("load"));
  page.submit("contact");
  await settle();
  const [consent, start, ...events] = page.browser.dataLayer!;
  assert.deepEqual(Array.from(consent as IArguments).slice(0, 2), ["consent", "default"]);
  assert.equal((start as Record<string, unknown>).event, "gtm.js");
  assert.deepEqual(events.map((entry) => (entry as Record<string, unknown>).event), ["page_view", "form_submit", "contact_submitted"]);
  const [, submitted, conversion] = events as Record<string, unknown>[];
  assert.equal(submitted.content_id, "contact");
  assert.ok("content_id" in conversion && conversion.content_id === undefined, "an earlier event's form is cleared");
  assert.equal(submitted.page_location, `${origin}/about?utm_source=news`);
  assert.equal(submitted.page_referrer, "https://news.example");
  assert.doesNotMatch(JSON.stringify(page.browser.dataLayer), /ada/);
});

test("a visitor moved to their own language still counts as coming from where they came from", async (t) => {
  const page = preferences(t, "gtm", "granted", "/fr/about", { arrivedFrom: "https://search.example/results?q=ada" });
  page.scripts[0]?.dispatchEvent(new Event("load"));
  await settle();
  const view = page.browser.dataLayer!.find((entry) => (entry as Record<string, unknown>).event === "page_view") as Record<string, unknown>;
  assert.equal(view.page_referrer, "https://search.example");
  assert.equal(sessionStorage.getItem("three-acts:arrived-from"), null, "and only for that page");
});

test("a form says whether analytics heard of it, and follows the visitor's choice", async (t) => {
  const page = preferences(t, "ga4", undefined, "/about", { id: "G-CHOICE" });
  assert.equal(page.recording(), "unanswered");
  page.grant();
  assert.equal(page.recording(), null, "nobody knows while the script loads");
  page.scripts[0].dispatchEvent(new Event("load"));
  await settle();
  assert.equal(page.recording(), "recorded");
  page.withdraw();
  assert.equal(page.recording(), "refused");
  page.sync("granted");
  await settle();
  assert.equal(page.recording(), "recorded", "another tab allowed it again");
});

test("a form says when an ad blocker stopped the script, until a retry loads it", async (t) => {
  const page = preferences(t, "ga4", "granted", "/about", { id: "G-BLOCKED" });
  page.scripts[0].dispatchEvent(new Event("error"));
  await settle();
  assert.equal(page.recording(), "blocked");
  page.grant();
  page.scripts[1].dispatchEvent(new Event("load"));
  await settle();
  assert.equal(page.recording(), "recorded");
});

test("a form says when an ad blocker put an empty script in place of Google's", async (t) => {
  const page = preferences(t, "ga4", "granted", "/about", { id: "G-STUB" });
  delete page.browser.google_tag_manager;
  page.scripts[0].dispatchEvent(new Event("load"));
  await settle();
  assert.equal(page.recording(), "blocked");
  page.withdraw();
  page.sync("granted");
  assert.equal(page.recording(), "blocked", "and still after allowing it again");
});

for (const { name, saved, path, consent, signal, recording } of [
  { name: "from a page that records nobody", saved: "granted", path: "/cart", recording: "unrecorded" },
  { name: "from a page that doesn't ask", path: "/checkout", recording: "unrecorded" },
  { name: "after saying no, on any page", saved: "denied", path: "/cart", recording: "refused" },
  { name: "with a browser that asks not to be tracked", consent: "always", signal: true, recording: "refused" }
]) {
  test(`a form sent ${name} says ${recording}`, (t) => {
    assert.equal(preferences(t, "ga4", saved, path, { consent, signal }).recording(), recording);
  });
}

test("a website without analytics says so, and only beside a form", (t) => {
  Object.defineProperty(globalThis, "document", { configurable: true, value: { querySelector: () => null } });
  t.after(() => Reflect.deleteProperty(globalThis, "document"));
  assert.equal(withRecording("/forms/submit"), "/forms/submit?analytics=unrecorded");
  assert.equal(withRecording("/forms/definitions?form=visit"), "/forms/definitions?form=visit");
});

test("what brought a visitor is remembered from the moment they agree until they change their mind", (t) => {
  const kept = "three-acts:visit-source";
  // The provider's script never loads here, as behind an ad blocker.
  const page = preferences(t, "ga4", undefined, "/about?utm_source=news", { id: "G-SOURCE" });
  assert.equal(page.other.has(kept), false);
  page.grant();
  for (const part of ['"source":"news"', '"host":"news.example"', '"path":"/about"']) assert.ok(page.other.get(kept)!.includes(part), part);
  page.withdraw();
  assert.equal(page.other.has(kept), false);
  page.grant();
  assert.equal(page.other.has(kept), true);
  page.sync("denied");
  assert.equal(page.other.has(kept), false, "turned off in another tab");
});

test("nothing is remembered for someone who refused", (t) => {
  assert.equal(preferences(t, "ga4", "denied", "/about?utm_source=news").other.has("three-acts:visit-source"), false);
});

test("a site that doesn't ask remembers at once, but not against the browser's own signal", (t) => {
  for (const signal of [false, true]) {
    const page = preferences(t, "plausible", undefined, "/checkout?utm_source=news", { consent: "always", signal });
    assert.equal(page.other.has("three-acts:visit-source"), !signal);
  }
});

test("agreeing on a later page adds the earlier ones the first time only", (t) => {
  const page = preferences(t, "ga4", undefined, "/contact", { id: "G-LATER" });
  Object.assign(page.browser, { navigation: { currentEntry: { index: 1 }, entries: () => [{ url: `${origin}/?utm_source=news` }, { url: `${origin}/contact` }] } });
  const paths = () => (JSON.parse(page.other.get("three-acts:visit-source")!) as { pages: { path: string }[] }).pages.map(({ path }) => path);
  page.grant();
  assert.deepEqual(paths(), ["/", "/contact"]);
  page.withdraw();
  page.grant();
  assert.deepEqual(paths(), ["/contact"]);
});

test("a page shown again after going back follows the latest answer", async (t) => {
  const page = preferences(t, "plausible", undefined, "/about");
  const showAgain = () => page.browser.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  page.grant();
  await settle();
  page.other.delete("three-acts:visit-source");
  showAgain();
  assert.equal(page.other.has("three-acts:visit-source"), true);
  // Turned off on another page of this visit.
  page.storage.value = "denied";
  showAgain();
  assert.equal(page.other.has("three-acts:visit-source"), false);
  page.submit();
  assert.deepEqual(page.posts, ["pageview"]);
});

test("a visitor from an app, such as Gmail on Android, is recorded like any other", async (t) => {
  const page = preferences(t, "plausible", undefined, "/about?utm_source=news", { consent: "always", arrivedFrom: "android-app://com.google.android.gm/" });
  await settle();
  assert.deepEqual(page.posts, ["pageview"]);
  assert.match(page.other.get("three-acts:visit-source")!, /"source":"news"/);
});

test("a page that was still asking stops once it was answered elsewhere, and doesn't count its old ad again", (t) => {
  const page = preferences(t, "ga4", undefined, "/?utm_source=one", { id: "G-ELSEWHERE" });
  assert.equal(page.asking(), true);
  const at = Date.now();
  page.other.set("three-acts:visit-source", JSON.stringify({ ads: [{ source: "one", at }, { source: "two", at }], pages: [{ path: "/menu", at }], skipped: 0 }));
  page.storage.value = "granted";
  page.browser.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
  assert.deepEqual([page.asking(), page.details.open, page.grantDisabled()], [false, false, true]);
  assert.doesNotMatch(page.other.get("three-acts:visit-source")!, /two.*one/);

  const tab = preferences(t, "ga4", undefined, "/about", { id: "G-OTHERTAB" });
  tab.sync("denied");
  assert.deepEqual([tab.asking(), tab.details.open], [false, false]);
});
