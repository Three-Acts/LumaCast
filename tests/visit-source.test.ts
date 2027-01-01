import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { fetchWithVisitSource, followVisit, forgetVisit, visitSource, visitSourceHeader } from "../src/lib/visit-source";

const origin = "https://example.com";
const day = 24 * 60 * 60 * 1000;

/** A browser that opens the given addresses one after the other. */
function visitor(t: TestContext, { tracked = true, history = true, now = Date.UTC(2027, 0, 4, 9), timeZone = "UTC" } = {}) {
  t.mock.timers.enable({ apis: ["Date"], now });
  const stored = new Map<string, string>();
  const opened: string[] = [];
  const storage = {
    blocked: false,
    getItem: (key: string) => stored.get(key) ?? null,
    setItem(key: string, value: string) {
      if (this.blocked) throw new Error("Storage unavailable");
      stored.set(key, value);
    },
    removeItem: (key: string) => { stored.delete(key); }
  };
  const define = (name: string, value: unknown) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => original ? Object.defineProperty(globalThis, name, original) : Reflect.deleteProperty(globalThis, name));
  };
  const document = { referrer: "", querySelector: () => tracked ? {} : null, documentElement: { dataset: { timeZone } } };
  const window = history ? { navigation: { get currentEntry() { return { index: opened.length - 1 }; }, entries: () => opened.map((url) => ({ url })) } } : {};
  for (const [name, value] of Object.entries({ localStorage: storage, document, window })) define(name, value);
  return {
    storage, stored,
    open(path: string, { from = "", agreed = true, earlier }: { from?: string; agreed?: boolean; earlier?: boolean } = {}) {
      document.referrer = from || opened.at(-1) || "";
      opened.push(origin + path);
      define("location", new URL(path, origin));
      if (agreed) followVisit(from, { earlier });
    },
    sent: () => JSON.parse(visitSource() ?? "null") as unknown
  };
}

test("a visit just after midnight counts for the site's day", (t) => {
  const { open, sent } = visitor(t, { now: Date.UTC(2027, 0, 3, 23), timeZone: "Africa/Johannesburg" });
  open("/?utm_source=news");
  assert.deepEqual(sent(), { ads: [{ source: "news", day: "2027-01-04" }], pages: ["/"] });
});

test("the ad and the pages are still known several pages later", (t) => {
  const { open, sent, stored } = visitor(t);
  open("/zu/services?utm_source=facebook&utm_medium=paid&utm_campaign=summer-sale&fbclid=secret&email=ada@example.com", { from: "https://l.facebook.com" });
  open("/zu/prices#fees");
  open("/zu/prices");
  open("/contact?name=Ada");
  assert.deepEqual(sent(), {
    ads: [{ source: "facebook", medium: "paid", campaign: "summer-sale", day: "2027-01-04" }], pages: ["/zu/services", "/zu/prices", "/contact"]
  });
  assert.doesNotMatch([...stored.values()].join(), /secret|ada/i);
});

test("agreeing on a later page recovers where the visit began, and nothing is kept until then", (t) => {
  const { open, sent, stored } = visitor(t);
  open("/?utm_source=google&utm_medium=cpc", { from: "https://www.google.com", agreed: false });
  open("/about", { agreed: false });
  assert.equal(stored.size, 0);
  followVisit("", { earlier: true });
  assert.deepEqual(sent(), { ads: [{ source: "google", medium: "cpc", day: "2027-01-04" }], pages: ["/", "/about"] });
});

test("a browser without that history still gives the page before", (t) => {
  const { open, sent } = visitor(t, { history: false });
  open("/?utm_source=news", { agreed: false });
  open("/about", { earlier: true });
  assert.deepEqual(sent(), { ads: [{ source: "news", day: "2027-01-04" }], pages: ["/", "/about"] });
});

test("every ad is kept with the pages before it, and opening the same one again isn't another", (t) => {
  const { open, sent } = visitor(t);
  open("/?utm_source=news");
  for (const campaign of ["spring", "autumn", "autumn"]) {
    t.mock.timers.tick(day);
    open(`/?utm_source=google&utm_campaign=${campaign}`);
  }
  const google = { source: "google" };
  assert.deepEqual(sent(), {
    ads: [{ source: "news", day: "2027-01-04" }, { ...google, campaign: "spring", day: "2027-01-05", after: 1 }, { ...google, campaign: "autumn", day: "2027-01-06", after: 2 }], pages: ["/", "/", "/"]
  });
});

test("of many ads the first and the latest stay", (t) => {
  const { open, sent } = visitor(t);
  for (let ad = 1; ad <= 8; ad += 1) open(`/?utm_source=ad-${ad}`);
  assert.deepEqual((sent() as { ads: { source: string }[] }).ads.map(({ source }) => source), ["ad-1", "ad-5", "ad-6", "ad-7", "ad-8"]);
});

test("click IDs only say which service the ad ran on", (t) => {
  for (const [query, source] of [["gclid=secret&gad_campaignid=123", "google"], ["msclkid=secret", "bing"]]) {
    forgetVisitIn(t, `/?${query}`, (sent, kept) => {
      assert.deepEqual(sent, { ads: [{ source, medium: "cpc", ...(source === "google" && { campaign: "123" }), day: "2027-01-04" }], pages: ["/"] });
      assert.doesNotMatch(kept, /secret/);
    });
  }
  forgetVisitIn(t, "/?fbclid=secret", (sent) => assert.deepEqual(sent, { ads: [], referrer: "facebook.com", day: "2027-01-04", pages: ["/"] }));
});

function forgetVisitIn(t: TestContext, path: string, check: (sent: unknown, kept: string) => void) {
  t.mock.timers.reset();
  const { open, sent, stored } = visitor(t);
  open(path);
  check(sent(), [...stored.values()].join());
}

test("without an ad the website that linked here is named", (t) => {
  const { open, sent } = visitor(t);
  open("/about", { from: "https://www.google.com" });
  open("/contact");
  assert.deepEqual(sent(), { ads: [], referrer: "google.com", day: "2027-01-04", pages: ["/about", "/contact"] });
});

test("private pages are never listed, but an ad that led to one still counts", (t) => {
  const { open, sent } = visitor(t);
  open("/checkout?utm_source=news", { from: "https://pay.example" });
  assert.deepEqual(sent(), { ads: [{ source: "news", day: "2027-01-04" }], pages: [] });
  for (const path of ["/account/orders/12", "/zu/cart", "/shop", "/fr/sign-in"]) open(path);
  assert.deepEqual(sent(), { ads: [{ source: "news", day: "2027-01-04" }], pages: ["/shop"] });
});

test("everything is forgotten after 30 days, and at once when the visitor turns tracking off", (t) => {
  const { open, sent } = visitor(t);
  open("/?utm_source=news", { from: "https://news.example" });
  t.mock.timers.tick(20 * day);
  open("/about");
  t.mock.timers.tick(11 * day);
  assert.deepEqual(sent(), { ads: [], day: "2027-01-24", pages: ["/about"] });
  forgetVisit();
  assert.equal(sent(), null);
});

test("a long visit keeps where it began and what was read last, in a size every host accepts", (t) => {
  const { open } = visitor(t);
  open(`/?utm_source=${"ü".repeat(500)}`);
  for (let page = 1; page <= 40; page += 1) open(`/journal/${"é".repeat(60)}-${page}`);
  const value = visitSource()!;
  const { pages, skipped } = JSON.parse(value) as { pages: string[]; skipped: number };
  assert.match(value, /^[ -~]{1,4000}$/);
  assert.equal(pages[0], "/");
  assert.match(pages.at(-1)!, /-40$/);
  assert.equal(pages.length + skipped, 41);
});

test("only a form, booking or order carries it, and it never stops one", async (t) => {
  const { open, storage, stored } = visitor(t);
  open("/?utm_source=news");
  const calls: Headers[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    calls.push(new Headers(init?.headers));
    return new Response();
  });
  const post = { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" };
  for (const url of ["/api/forms/submit", "/api/forms/submit?analytics=recorded", "https://api.example/api/shop/checkout"]) await fetchWithVisitSource(url, post);
  for (const call of calls.splice(0)) {
    assert.match(call.get(visitSourceHeader)!, /"source":"news"/);
    assert.equal(call.get("content-type"), "application/json");
  }
  await fetchWithVisitSource("/api/auth/sign-in", post);
  await fetchWithVisitSource("/api/forms/submit");
  stored.set("three-acts:visit-source", "{\"ads\":7}");
  await fetchWithVisitSource("/api/forms/submit", post);
  storage.getItem = () => { throw new Error("Storage unavailable"); };
  await fetchWithVisitSource("/api/forms/submit", post);
  assert.deepEqual(calls.map((headers) => headers.get(visitSourceHeader)), [null, null, null, null]);
});

test("full storage leaves the page as it is, and a website that stopped tracking sends nothing", (t) => {
  const full = visitor(t);
  full.storage.blocked = true;
  full.open("/?utm_source=news");
  assert.equal(full.sent(), null);
  t.mock.timers.reset();
  const { open, sent } = visitor(t, { tracked: false });
  open("/?utm_source=news");
  assert.equal(sent(), null);
});

test("an address someone put in a tag or a path is never kept", (t) => {
  const { open, sent, stored } = visitor(t);
  open("/?utm_source=ada%2540example.com&utm_medium=email");
  open("/?utm_source=news&utm_content=ada%40example.com&utm_campaign=https%3A%2F%2Fx.example%2F%3Fgclid%3Dada");
  for (const path of ["/unsubscribe/ada@example.com", "/unsubscribe/ada%40example.com", "/unsubscribe/ada%2540example.com", "/a%3Fname=ada"]) open(path);
  assert.deepEqual(sent(), { ads: [{ source: "news", day: "2027-01-04", after: 1 }], pages: ["/", "/"] });
  assert.doesNotMatch([...stored.values()].join(), /ada/);
});

test("an app as the referrer, or a clock that was wrong, spoils nothing", (t) => {
  const { open, sent } = visitor(t, { now: Date.UTC(2030, 0, 1) });
  open("/?utm_source=future", { from: "android-app://com.google.android.gm/" });
  assert.equal((sent() as { ads: unknown[] }).ads.length, 1);
  t.mock.timers.setTime(Date.UTC(2027, 0, 4));
  open("/about", { from: "null" });
  assert.deepEqual(sent(), { ads: [], day: "2027-01-04", pages: ["/about"] });
});

test("going back to an ad's page is not another ad", (t) => {
  const { open, sent } = visitor(t);
  open("/?utm_source=one");
  open("/menu?utm_source=two");
  open("/?utm_source=one", { agreed: false });
  followVisit("", { shownAgain: true });
  for (const type of ["back_forward", "reload"]) {
    const arrival = t.mock.method(performance, "getEntriesByType", () => [{ type }]);
    followVisit("");
    arrival.mock.restore();
  }
  assert.deepEqual((sent() as { ads: { source: string }[] }).ads.map(({ source }) => source), ["one", "two"]);
});
