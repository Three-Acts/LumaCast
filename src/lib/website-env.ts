import { readOnly } from "../text/common.json";
import { fetchWithVisitSource } from "./visit-source";

/** Routing identifiers are public. The shared API authorises each request independently. */
export const workspace = import.meta.env?.PUBLIC_WORKSPACE?.trim() || undefined;
export const siteSlug = import.meta.env?.PUBLIC_SITE?.trim() || undefined;
export const siteStorageScope = workspace ? `:${workspace}/${siteSlug ?? "main"}` : "";

export const transportOptions = {
  baseUrl: import.meta.env?.PUBLIC_API_URL,
  workspace,
  site: siteSlug,
  // Preserve the real website layout while keeping test traffic off live accounts, forms and payments.
  fetch: import.meta.env?.SITE_READ_ONLY
    ? async () => Response.json({ ok: false, error: {
      code: import.meta.env?.SITE_DRAFT ? "draft_preview_read_only" : "staging_read_only",
      message: import.meta.env?.SITE_DRAFT ? readOnly.draft : readOnly.staging
    } }, { status: 403 })
    // The example bookings have no API behind them. Everything else still goes to one.
    : import.meta.env?.SITE_DEMO_BOOKINGS
      ? async (url: RequestInfo | URL, init?: RequestInit) => await (await import("../content/demo/bookings")).answerBooking(url, init) ?? fetch(url, init)
      : import.meta.env?.SITE_ANALYTICS ? fetchWithVisitSource : undefined
};
