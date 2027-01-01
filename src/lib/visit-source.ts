import { analyticsPageUrl } from "./analytics-events";

/**
 * Remembers which ad brought a visitor and the pages they open, so a form, booking or order can say what led to it.
 * It stays in their own browser until they send one, and only while analytics is allowed. See docs/analytics.md.
 */

/** Read by the platform, which checks it again. The body stays what the visitor typed. */
export const visitSourceHeader = "X-Visit-Source";

type Campaign = { source: string; medium?: string; campaign?: string; content?: string; term?: string };
type Dated = { at: number };
type Visit = {
  /** The links with campaign tags they came through, oldest first. */
  ads: (Campaign & Dated)[];
  /** The website that linked to them. */
  referrer?: { host: string } & Dated;
  pages: ({ path: string } & Dated)[];
  /** Pages dropped from the middle of a long visit. */
  skipped: number;
};

const key = "three-acts:visit-source";
const lifetime = 30 * 24 * 60 * 60 * 1000;
const longestList = 20;
const mostAds = 5;
// Hosts limit all headers of a request together.
const longestHeader = 4000;

/** Null while nothing is remembered. What is older than 30 days is forgotten. */
function read(): Visit | null {
  try {
    const visit = JSON.parse(localStorage.getItem(key) ?? "null") as Visit | null;
    if (!visit) return null;
    // A date after tomorrow comes from a clock that was wrong.
    const recent = ({ at }: Dated) => at > Date.now() - lifetime && at < Date.now() + 24 * 60 * 60 * 1000;
    const pages = visit.pages.filter(recent);
    return {
      ads: visit.ads.filter(recent), pages, skipped: pages.length ? visit.skipped : 0,
      ...(visit.referrer && recent(visit.referrer) && { referrer: visit.referrer })
    };
  } catch {
    return null;
  }
}

/** Some newsletters put the reader's address in their links, and some tags hold a whole link with its query. */
const personal = /@|:\/\/|[?&#][^=]*=|%(?:25)*(?:40|3f|23)/i;
const clean = (value: string | null) => !value || personal.test(value) ? "" : value.trim().slice(0, 100);

/** The link's own tags. Click IDs identify a person's click, so only what they say about the ad is kept. */
function campaignOf(params: URLSearchParams): Campaign | undefined {
  const tag = (name: string) => clean(params.get(`utm_${name}`));
  const google = ["gclid", "gbraid", "wbraid", "gad_source", "gad_campaignid"].some((name) => params.has(name));
  const paid = google ? "google" : params.has("msclkid") ? "bing" : "";
  const source = tag("source") || paid;
  if (!source) return undefined;
  const details = {
    medium: tag("medium") || (paid && "cpc"), campaign: tag("campaign") || clean(params.get("gad_campaignid")), content: tag("content"), term: tag("term")
  };
  return { source, ...Object.fromEntries(Object.entries(details).filter(([, value]) => value)) };
}

const sameCampaign = (one: Campaign & Dated, other: Campaign) => JSON.stringify({ ...one, at: undefined }) === JSON.stringify(other);

function add(visit: Visit, address: URL, referrer: string, returning = false): void {
  // Always later than what came before, which tells the pages an ad led to from the ones before it.
  const at = Math.max(Date.now(), (visit.pages.at(-1)?.at ?? 0) + 1);
  const url = analyticsPageUrl(address);
  const pathname = url ? new URL(url).pathname : "";
  const path = personal.test(pathname) ? "" : pathname;
  const ad = campaignOf(address.searchParams);
  const latest = visit.ads.at(-1);
  // Reloading the page or going back to it is not another ad.
  const another = ad && !(latest && (returning || sameCampaign(latest, ad)));
  if (another) visit.ads.push({ ...ad, at });
  // The first and the latest say the most.
  if (visit.ads.length > mostAds) visit.ads.splice(1, 1);
  // Facebook marks its links even where the app hides that it sent someone.
  const from = URL.canParse(referrer) ? new URL(referrer).hostname.replace(/^(?:www|m|lm?)\./, "") : address.searchParams.has("fbclid") ? "facebook.com" : "";
  // Someone coming back from paying lands on a private page, and the payment page didn't bring them.
  if (path && from && !visit.referrer) visit.referrer = { host: from, at };

  if (!path || (!another && visit.pages.at(-1)?.path === path)) return;
  visit.pages.push({ path, at });
  // Where they landed says the most, then what they read last.
  if (visit.pages.length > longestList) {
    visit.pages.splice(1, 1);
    visit.skipped += 1;
  }
}

/** The pages of this visit before the current one. The browser's own history has them, so nothing was saved before the visitor agreed. */
function earlierPages(): URL[] {
  type Entry = { url: string | null };
  const { navigation } = window as { navigation?: { currentEntry: Entry & { index: number } | null; entries(): Entry[] } };
  const urls = navigation?.currentEntry
    ? navigation.entries().slice(0, navigation.currentEntry.index).map(({ url }) => url)
    : [document.referrer];
  return urls.flatMap((url) => url && URL.canParse(url) && new URL(url).origin === location.origin ? [new URL(url)] : []);
}

/**
 * Adds this page, and the ad if one led here. Someone who just agreed also gets the `earlier` pages of this visit.
 * `shownAgain` is a page the browser kept and shows again after going back. It never stops analytics or the page.
 */
export function followVisit(referrer: string, { earlier = false, shownAgain = false } = {}): void {
  try {
    const visit = read() ?? { ads: [], pages: [], skipped: 0 };
    if (earlier) for (const address of earlierPages()) add(visit, address, "");
    const [arrival] = performance.getEntriesByType("navigation") as PerformanceNavigationTiming[];
    add(visit, new URL(location.href), referrer, shownAgain || arrival?.type === "back_forward" || arrival?.type === "reload");
    localStorage.setItem(key, JSON.stringify(visit));
  } catch {
    // Without storage a form is sent without it.
  }
}

export function forgetVisit(): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Nothing could be stored either.
  }
}


/** What to send, as JSON that fits a header, or null. A website that stopped tracking sends nothing. */
export function visitSource(): string | null {
  // The site's own day, like its other dates. Swedish writes it as 2027-01-04.
  const { timeZone } = document.documentElement.dataset;
  const dayOf = ({ at }: Dated) => new Date(at).toLocaleDateString("sv-SE", { timeZone });
  const visit = document.querySelector("[data-site-analytics]") && read();
  if (!visit) return null;
  const { ads, pages, referrer } = visit;
  if (!ads.length && !referrer && !pages.length) return null;
  let { skipped } = visit;
  for (;;) {
    const sent = {
      ads: ads.map(({ at, ...ad }) => ({ ...ad, day: dayOf({ at }), after: pages.filter((page) => page.at < at).length || undefined })),
      ...(!ads.length && { referrer: referrer?.host, day: dayOf(referrer ?? pages[0]!) }), pages: pages.map(({ path }) => path), ...(skipped && { skipped })
    };
    // A header only takes plain characters.
    const value = JSON.stringify(sent).replace(/[^ -~]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`);
    if (value.length <= longestHeader) return value;
    if (pages.length > 1) {
      pages.splice(1, 1);
      skipped += 1;
    } else if (ads.length > 1) ads.splice(1, 1);
    else return null;
  }
}

/** Sends a form, booking or order together with what brought the visitor. Every other request goes out as it is. */
export const fetchWithVisitSource: typeof fetch = (input, init) => {
  if (init?.method !== "POST" || !/\/(?:forms\/submit|shop\/checkout)(?:\?|$)/.test(String(input))) return fetch(input, init);
  const headers = new Headers(init.headers);
  try {
    const value = visitSource();
    if (value) headers.set(visitSourceHeader, value);
  } catch {
    // It never stops what the visitor sends.
  }
  return fetch(input, { ...init, headers });
};
