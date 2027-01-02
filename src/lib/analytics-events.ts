import { SCROLL_DEPTHS } from "@three-acts/sdk/analytics";
import { formsApiPaths, isHoneypotTripped } from "@three-acts/sdk/forms";

/**
 * The playbook: what every website records, whichever provider it uses. The
 * names come from `ANALYTICS_EVENTS` in the SDK, where Source's reports read them.
 */

export type EventParams = Record<string, string | number>;
/** Hands an event to the provider. Returns false while recording is off, so nothing is marked as done. */
export type RecordEvent = (name: string, params?: EventParams) => boolean;

export const formSubmitted = "three-acts:form-submitted";

const siteEvent = "three-acts:site-event";

/** Records something only this website has, beside the events every website sends. Never pass on what someone typed. */
export function recordSiteEvent(name: string, params: EventParams = {}): void {
  if (import.meta.env.SITE_ANALYTICS) window.dispatchEvent(new CustomEvent(siteEvent, { detail: { name, params } }));
}

/** Forms that also count as a conversion of their own. */
const conversions: Readonly<Record<string, string>> = {
  contact: "contact_submitted", inquiry: "enquiry_submitted", newsletter: "newsletter_signup_requested"
};

/**
 * Nothing is recorded on these pages or the ones under them, in any language. Add a page whose address alone says
 * something personal, such as "services/trauma" for a clinic.
 */
const privatePages: readonly string[] = ["account", "cart", "checkout", "sign-in", "sign-up", "reset-password"];

/** A page's address without its query or fragment, or null for a private page. */
export function analyticsPageUrl(location: URL, unrecorded = privatePages): string | null {
  if (location.protocol !== "https:" && location.protocol !== "http:") return null;
  try {
    const parts = decodeURIComponent(location.pathname).replaceAll("\\", "/").toLowerCase().split("/").filter(Boolean);
    // An earlier page of the visit can be in another language than this one.
    const pages = [parts, ...(/^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/.test(parts[0]) ? [parts.slice(1)] : [])].map((page) => `${page.join("/")}/`);
    return pages.some((page) => unrecorded.some((hidden) => page.startsWith(`${hidden}/`))) ? null : location.origin + location.pathname;
  } catch {
    return null;
  }
}

/** Called only after the platform confirms success. It carries the form's name and none of its contents. */
export function recordFormSubmit(form: string, websiteHoneypot: string): void {
  if (import.meta.env.SITE_ANALYTICS && typeof window !== "undefined" && !isHoneypotTripped({ website: websiteHoneypot })) {
    window.dispatchEvent(new CustomEvent(formSubmitted, { detail: form }));
  }
}

/** Whether this page is recorded, and if not, why: the visitor said no, hasn't answered, blocks the script, or the page or website records nobody. */
export type Recording = "recorded" | "refused" | "unanswered" | "blocked" | "unrecorded";

/**
 * Tells the platform, beside a form, whether the analytics provider will hear of it too, so Source can explain the
 * difference between the two counts. It says nothing else about the visitor. Nobody knows while the script still loads.
 */
export function withRecording<Path extends string>(path: Path): Path {
  if (path !== formsApiPaths.submit() || typeof document === "undefined") return path;
  const settings = document.querySelector<HTMLElement>("[data-site-analytics]");
  const recording = settings ? settings.dataset.recording : "unrecorded" satisfies Recording;
  return (recording ? `${path}?analytics=${recording}` : path) as Path;
}

const formParams = (form: string): EventParams => ({ content_type: "form", content_id: form });

/** Where a link goes, or null when it leads to a private page. */
function linkAddress(link: HTMLAnchorElement): string | null {
  const url = new URL(link.href);
  if (url.origin === location.origin) return analyticsPageUrl(url);
  // An email or phone link has no origin, and its query can hold a drafted message.
  return /^(?:https?|mailto|tel):$/.test(url.protocol) ? link.href.split(/[?#]/, 1)[0] : "";
}

/** Reports what a visitor does on the page. It never reads what they type. */
export function observePage(record: RecordEvent): void {
  let reached = 0;
  // What fits on the screen has been reached without scrolling, so a short page counts as read.
  for (const type of ["load", "scroll"]) {
    window.addEventListener(type, () => {
      const seen = (window.scrollY + window.innerHeight) / document.documentElement.scrollHeight * 100;
      while (seen >= SCROLL_DEPTHS[reached] && record("scroll", { percent_scrolled: SCROLL_DEPTHS[reached] })) reached++;
    }, { passive: true });
  }

  document.addEventListener("click", ({ target }) => {
    const control = (target as Element).closest<HTMLElement>("a[href], button, summary");
    if (!control || control.closest("[data-site-analytics]")) return;
    const link = control instanceof HTMLAnchorElement ? control : undefined;
    const address = link ? linkAddress(link) : "";
    // Links to someone's account or cart can carry their name.
    if (address === null) return;
    // A part of the page can name itself with data-link-area, to tell equal buttons apart.
    const area = control.closest<HTMLElement>("[data-link-area]")?.dataset.linkArea;
    record("click", {
      link_text: (control.dataset.linkText || control.textContent.trim() || control.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 100),
      link_url: address, outbound: String(Boolean(link?.host) && link?.host !== location.host),
      ...(area && { link_area: area })
    });
  }, { capture: true });

  window.addEventListener(siteEvent, (event) => {
    const { name, params } = (event as CustomEvent<{ name: string; params: EventParams }>).detail;
    record(name, params);
  });

  const started = new Set<string>();
  document.addEventListener("input", ({ target }) => {
    const form = (target as Element).closest<HTMLElement>("form[data-form]")?.dataset.form;
    if (form && !started.has(form) && record("form_start", formParams(form))) started.add(form);
  });
  window.addEventListener(formSubmitted, (event) => {
    const form = (event as CustomEvent<string>).detail;
    record("form_submit", formParams(form));
    if (Object.hasOwn(conversions, form)) record(conversions[form]);
  });
}
