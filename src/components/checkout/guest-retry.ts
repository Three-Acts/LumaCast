import type { CheckoutRequest } from "@three-acts/sdk/commerce";
import { siteStorageScope } from "../../lib/website-env";

const KEY = `three-acts:guest-draft:v1${siteStorageScope}`;
const SESSION = `three-acts:guest-session:v1${siteStorageScope}`;
const TTL = 15 * 60 * 1000;

type Details = {
  name: string;
  email: string;
  billing: NonNullable<CheckoutRequest["billing"]>;
};
type Draft = {
  expires: number;
  session: string;
  digest: string;
  details?: Details;
  returnEntry?: string;
};

type TabNavigation = { currentEntry?: { key: string }; entries(): { key: string }[] };

// The provider is cross-origin. Only bind to a same-origin history entry once
// back in the shop. An opened child can inherit a copy of sessionStorage.
function navigation() {
  return (window as Window & { navigation?: TabNavigation }).navigation;
}

export function supportsGuestRetry() {
  try {
    return !window.opener && Boolean(navigation()?.currentEntry?.key && window.sessionStorage && window.localStorage);
  } catch {
    return false;
  }
}

export function discardGuestRetry() {
  try { window.sessionStorage.removeItem(KEY); } catch { /* Optional storage. */ }
}

/** Revoke other tabs' drafts even if a shopper signs in and out while away at payment. */
export function forgetGuestSession() {
  discardGuestRetry();
  try { window.localStorage.removeItem(SESSION); } catch { /* Storage unavailable. */ }
}

function read(): Draft | undefined {
  try {
    const raw = window.sessionStorage.getItem(KEY);
    if (!raw) return;
    const draft = JSON.parse(raw) as Draft;
    const remaining = draft.expires - Date.now();
    if (!supportsGuestRetry() || !Number.isFinite(remaining) || remaining > TTL || remaining < -60 * 60 * 1000 ||
        !draft.session || draft.session !== window.localStorage.getItem(SESSION) ||
        (draft.returnEntry && !navigation()?.entries().some((entry) => entry.key === draft.returnEntry))) {
      discardGuestRetry();
      return;
    }
    if (remaining <= 0 && draft.details) {
      delete draft.details;
      window.sessionStorage.setItem(KEY, JSON.stringify(draft));
    }
    return draft;
  } catch {
    discardGuestRetry();
    return undefined;
  }
}

/** Sweep on return from the provider as well as while a shop page stays open. */
export function expireGuestRetry() {
  const draft = read();
  if (draft?.details && typeof window.setTimeout === "function") {
    window.setTimeout(() => read(), Math.max(0, draft.expires - Date.now()) + 1);
  }
}

async function reference(id: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** No payment credentials, delivery recipient, phone, notes or preferences. */
export async function saveGuestRetry(id: string, request: CheckoutRequest) {
  discardGuestRetry();
  if (!supportsGuestRetry()) return;
  try {
    const session = window.localStorage.getItem(SESSION) || crypto.randomUUID();
    window.localStorage.setItem(SESSION, session);
    const { name, address, city, postalCode, country } = request.billing ?? request.shipping;
    const draft: Draft = {
      expires: Date.now() + TTL, digest: await reference(id), session,
      details: { name: request.customer.name, email: request.customer.email, billing: { name, address, city, postalCode, country } }
    };
    if (window.localStorage.getItem(SESSION) === session) {
      window.sessionStorage.setItem(KEY, JSON.stringify(draft));
      expireGuestRetry();
    }
  } catch {
    discardGuestRetry();
  }
}

export async function finishGuestRetry(id: string, status: "paid" | "failed" | "expired") {
  try {
    if (!read()) return;
    const digest = await reference(id);
    const draft = read();
    if (!draft || draft.digest !== digest) return;
    if (status === "paid") return discardGuestRetry();
    draft.returnEntry = navigation()?.currentEntry?.key;
    window.sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    discardGuestRetry();
  }
}

export function guestRetryExpiry() {
  const draft = read();
  return draft?.returnEntry ? draft.expires : undefined;
}

export function takeGuestRetry(): Details | undefined {
  const draft = read();
  discardGuestRetry();
  const details = draft?.details;
  if (!draft?.returnEntry || !details?.billing) return;
  const { name, address, city, postalCode, country } = details.billing;
  if (![details.name, details.email, name, address, city, postalCode, country].every((value) => typeof value === "string")) return;
  return { name: details.name, email: details.email, billing: { name, address, city, postalCode, country } };
}
