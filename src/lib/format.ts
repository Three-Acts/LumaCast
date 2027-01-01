import { formatMoney as formatMoneyBase } from "@three-acts/sdk/commerce";
import common from "../text/common.json";
import { fill } from "./text";

// The renderer reads the settings. In the browser the page already carries its language and time zone.
const settings = import.meta.env?.SSR
  ? await import("../content/loaders").then(({ loadSiteSettings }) => loadSiteSettings())
  : typeof document === "undefined" ? undefined : { locale: document.documentElement.lang, timeZone: document.documentElement.dataset.timeZone };
export const siteLocale = settings?.locale || "en-US";

/** An older browser may not know a new time zone. UTC is close enough there, and never fails. */
export function knownTimeZone(timeZone = "UTC"): string {
  try {
    new Intl.DateTimeFormat("en", { timeZone });
    return timeZone;
  } catch {
    return "UTC";
  }
}

/**
 * Dates are on the site's own clock, on both sides of hydration and for every
 * visitor: a time typed in Source is the time the page shows.
 */
export const siteTimeZone = knownTimeZone(settings?.timeZone);
const dateOptions = { year: "numeric", month: "long", day: "numeric" } as const;

export function formatMoney(amount: number, currency: string, locale = siteLocale): string {
  return formatMoneyBase(amount, currency, locale);
}

/** What an item costs. An item priced at zero reads "Free". Totals and other amounts use `formatMoney`. */
export function formatPrice(amount: number, currency: string, locale = siteLocale): string {
  return amount === 0 ? common.free : formatMoney(amount, currency, locale);
}

/** `2026-09-25T00:00:00.000Z` -> "September 25, 2026". */
export function formatDate(iso: string, locale = siteLocale, timeZone = siteTimeZone): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(locale, { ...dateOptions, timeZone });
}

/** `2026-09-25T14:30:00.000Z` -> "September 25, 2026, 02:30 PM". */
export function formatDateTime(iso: string, locale = siteLocale, timeZone = siteTimeZone): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString(locale, { ...dateOptions, timeZone, hour: "2-digit", minute: "2-digit" });
}

/**
 * The same moment written with the site's offset, `2027-02-01T00:00:00+02:00`, for search engines:
 * the day they read is then the day on the page. On UTC, or not a date, it stays as it is.
 */
export function withSiteOffset(iso: string, timeZone = siteTimeZone): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const name = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "longOffset" }).formatToParts(date).find(({ type }) => type === "timeZoneName")?.value;
  const [, sign, hours, minutes] = /^GMT([+-])(\d\d):(\d\d)$/.exec(name ?? "") ?? [];
  const ahead = (sign === "-" ? -1 : 1) * (Number(hours) * 60 + Number(minutes)) * 60_000;
  if (!ahead) return iso;
  return `${new Date(date.getTime() + ahead).toISOString().slice(0, 19)}${sign}${hours}:${minutes}`;
}

/**
 * A business's own clock time, such as `2026-12-30T18:00`, or two of them as a range. It carries no
 * time zone, so it reads the same for every visitor.
 */
export function formatLocal(local: string, options: Intl.DateTimeFormatOptions, until?: string): string {
  const format = new Intl.DateTimeFormat(siteLocale, { timeZone: "UTC", ...options });
  const at = (time: string) => new Date(`${time.length === 10 ? `${time}T00:00` : time}Z`);
  return until ? format.formatRange(at(local), at(until)) : format.format(at(local));
}

export const localTime = { hour: "numeric", minute: "2-digit" } as const;
export const localDay = { weekday: "short", day: "numeric", month: "long" } as const;

/** `90` -> "1.5 hours". */
export function formatMinutes(minutes: number): string {
  const inHours = minutes >= 60 && minutes % 30 === 0;
  return new Intl.NumberFormat(siteLocale, { style: "unit", unit: inHours ? "hour" : "minute", unitDisplay: "long" }).format(inHours ? minutes / 60 : minutes);
}

type Forms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };

/** The line from `src/text` that goes with a count: `formatCount({ one: "{count} item", other: "{count} items" }, 2)`. */
export function formatCount(forms: Forms, count: number, values: Parameters<typeof fill>[1] = {}): string {
  return fill(forms[new Intl.PluralRules(siteLocale).select(count)] ?? forms.other, { ...values, count });
}

/** A name in the middle of a sentence. German keeps its capitals. */
export function inSentence(name: string): string {
  return siteLocale.startsWith("de") ? name : name.toLocaleLowerCase(siteLocale);
}

/** `1` -> "01", for the numbers beside a list of steps. */
export const twoDigits = (number: number): string => String(number).padStart(2, "0");
