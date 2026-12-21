import { formatMoney as formatMoneyBase } from "@three-acts/sdk/commerce";

// Only the static renderer loads settings. A translated page can have a
// different document language, so islands use the original site setting.
const siteLocale = import.meta.env?.SSR
  ? await import("../content/loaders").then(async ({ loadSiteSettings }) => (await loadSiteSettings()).locale)
  : typeof document === "undefined" ? "en-US" : document.documentElement.dataset.siteLocale || "en-US";

/** Site dates follow UTC on both sides of hydration, including near midnight. */
const dateOptions = { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" } as const;

export function formatMoney(amount: number, currency: string, locale = siteLocale): string {
  return formatMoneyBase(amount, currency, locale);
}

/** `2026-09-25T00:00:00.000Z` -> "September 25, 2026". */
export function formatDate(iso: string, locale = siteLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(locale, dateOptions);
}

/** `2026-09-25T14:30:00.000Z` -> "September 25, 2026, 02:30 PM". */
export function formatDateTime(iso: string, locale = siteLocale): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(locale, { ...dateOptions, hour: "2-digit", minute: "2-digit" });
}
