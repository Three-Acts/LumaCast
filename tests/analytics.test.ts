import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { analyticsEvent } from "../src/lib/analytics-events";
import { analyticsPageUrl, setupAnalytics } from "../src/lib/site-analytics";

const origin = "https://example.com";

test("analytics excludes private routes, URL parameters, fragments and malformed paths", () => {
  assert.equal(analyticsPageUrl(new URL(`${origin}/about?email=private@example.com#user-details`)), `${origin}/about`);
  for (const path of ["/account", "/%61ccount", "/Account/details", "/checkout", "/checkout/complete", "/cart", "/sign-in", "/sign-up", "/reset-password", "/%7"]) {
    assert.equal(analyticsPageUrl(new URL(origin + path)), null, path);
  }
  assert.equal(analyticsPageUrl(new URL("file:///about")), null);
});

function preferences(t: TestContext, provider: "ga4" | "plausible", remembered?: string, path = "/about") {
  const analyticsId = provider === "ga4" ? "G-TEST" : "example.com";
  const key = `three-acts:analytics:v1:${provider}:${analyticsId}`;
  const browser = new EventTarget() as EventTarget & { threeActsGtagLayer?: IArguments[]; "ga-disable-G-TEST"?: boolean };
  const scripts: EventTarget[] = [];
  const posts: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    posts.push(JSON.parse(String(init.body)).name);
    return new Response();
  });
  const storage = {
    value: remembered ?? null,
    blocked: false,
    getItem: (name: string) => name === key ? storage.value : null,
    setItem(name: string, value: string) {
      if (this.blocked) throw new Error("Storage unavailable");
      assert.equal(name, key);
      this.value = value;
    }
  };
  const globals = {
    window: browser, localStorage: storage, location: new URL(path, origin),
    document: {
      createElement: () => Object.assign(new EventTarget(), { remove() {} }),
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
  const status = { textContent: "" };
  const grant = new EventTarget();
  const deny = Object.assign(new EventTarget(), { textContent: "" });
  const elements: Record<string, unknown> = {
    details, "[data-analytics-status]": status, "[data-analytics-grant]": grant, "[data-analytics-deny]": deny
  };
  setupAnalytics({
    dataset: { provider, analyticsId, openPreferences: "true" },
    querySelector: (selector: string) => elements[selector]
  } as unknown as HTMLElement);

  return {
    browser, scripts, storage, posts, status, details, deny,
    grant: () => grant.dispatchEvent(new Event("click")),
    withdraw: () => deny.dispatchEvent(new Event("click")),
    convert: () => browser.dispatchEvent(new CustomEvent(analyticsEvent, { detail: "newsletter_signup_requested" })),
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
  const settle = () => new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(page.details.open, true);
  page.withdraw();
  page.convert();
  assert.equal(page.browser.threeActsGtagLayer, undefined);
  assert.equal(page.scripts.length, 0);

  page.grant();
  page.scripts[0].dispatchEvent(new Event("error"));
  await settle();
  assert.deepEqual(page.commands(), []);
  page.grant();
  page.convert();
  assert.deepEqual(page.commands()[0], ["consent", "default", consent("granted")]);
  assert.equal(page.deny.textContent, "Turn off analytics");
  page.withdraw();
  page.withdraw();
  page.convert();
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
  page.convert();
  assert.equal(disabled(), true);
  assert.equal(page.deny.textContent, "Keep off");
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("denied")]);
  page.grant();
  assert.equal(disabled(), false);
  assert.deepEqual(page.commands().at(-1), ["consent", "update", consent("granted")]);
  page.convert();
  await settle();
  assert.equal(page.scripts.length, 2);
  assert.deepEqual(events(), ["page_view", "newsletter_signup_requested"]);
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
  page.convert();
  assert.equal(page.storage.value, "granted");
  assert.equal(page.status.textContent, "Analytics is off. This choice applies only to this page. Reloading may restore your previous choice.");
  page.storage.blocked = false;
  page.withdraw();
  assert.equal(page.storage.value, "denied");
  assert.equal(page.status.textContent, "Analytics is off.");
  page.sync("granted");
  page.convert();
  page.sync("unknown");
  page.convert();
  page.sync("granted");
  page.sync(null);
  page.convert();
  assert.equal(page.details.open, false);
  assert.deepEqual(page.posts, ["pageview", "Newsletter signup requested"]);
});

test("remembering a grant never loads a tag on a private route", (t) => {
  const page = preferences(t, "ga4", "granted", "/account");
  page.convert();
  assert.equal(page.scripts.length, 0);
  assert.equal(page.browser.threeActsGtagLayer, undefined);
});
