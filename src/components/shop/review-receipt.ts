import { siteStorageScope } from "../../lib/website-env";

export const RECEIPT_LIFETIME = 24 * 60 * 60 * 1000;
type ReviewReceipt = { id: string; createdAt: number };

/** Scope the acknowledgement to this tab, website, product and submitting shopper. */
export function reviewReceiptKey(slug: string, shopper: string | null) {
  return `three-acts:review:v1${siteStorageScope}:${JSON.stringify([slug, shopper])}`;
}

/** No review text, name, email or credential belongs in the receipt. */
export function saveReviewReceipt(key: string, id: string | null) {
  const receipt = id ? { id, createdAt: Date.now() } : null;
  try {
    if (receipt) window.sessionStorage.setItem(key, JSON.stringify(receipt));
    else window.sessionStorage.removeItem(key);
  } catch {
    // The in-page confirmation works even if the browser blocks storage.
  }
  return receipt;
}

export function readReviewReceipt(key: string): ReviewReceipt | null {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw) return null;
    const receipt = JSON.parse(raw);
    const age = Date.now() - receipt?.createdAt;
    if (typeof receipt?.id === "string" && receipt.id && Number.isFinite(receipt.createdAt) && age >= 0 && age < RECEIPT_LIFETIME) {
      return { id: receipt.id, createdAt: receipt.createdAt };
    }
  } catch {
    // Ignore malformed and inaccessible storage.
  }
  saveReviewReceipt(key, null);
  return null;
}
