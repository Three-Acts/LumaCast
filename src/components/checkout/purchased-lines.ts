import type { Cart, CartLine } from "@three-acts/sdk/commerce";
import { cartReady, cartStore, flushCart, savedCart } from "../../lib/cart";
import { sessionStore } from "../../lib/session-store";

export type PurchaseSnapshot = {
  updatedAt: string;
  lines: (CartLine & { revision?: string })[];
};

export type CartCleanup = "updated" | "review" | "retry";

export function snapshotPurchase(lines: CartLine[], updatedAt: string): PurchaseSnapshot {
  const current = cartStore.getState().updatedAt === updatedAt;
  return {
    updatedAt,
    lines: lines.map(({ slug, quantity, sku, productId }) => ({
      slug, quantity, sku, productId, revision: current ? cartStore.getLineRevision(slug) : undefined
    }))
  };
}

export function isPurchaseSnapshot(value: unknown): value is PurchaseSnapshot {
  const data = value as Partial<PurchaseSnapshot> | null;
  return typeof data?.updatedAt === "string" && Array.isArray(data.lines) && data.lines.length > 0 &&
    data.lines.every((line) => line && typeof line.slug === "string" && line.slug &&
      Number.isSafeInteger(line.quantity) && line.quantity > 0 &&
      [line.revision, line.productId, line.sku].every((field) => field === undefined || typeof field === "string"));
}

/** A remove then re-add can have the same slug, SKU and quantity. Require the original edit revision too. */
export function remainingPurchase(
  snapshot: PurchaseSnapshot, current: Cart, revision: (slug: string) => string | undefined
) {
  const purchased = new Map(snapshot.lines.map((line) => [line.slug, line]));
  let review = false;
  const lines = current.lines.filter((line) => {
    const original = purchased.get(line.slug);
    if (!original) return true;
    if (original.revision && revision(line.slug) === original.revision &&
        line.productId === original.productId && line.sku === original.sku && line.quantity === original.quantity) {
      return false;
    }
    review = true;
    return true;
  });
  return { lines, review };
}

function currentOwner(userId?: string) {
  return (!import.meta.env?.SITE_AUTH || sessionStore.getState()?.user.id === userId) &&
    (cartStore.getSaveTarget() !== "member" || cartStore.getPrincipal() === userId);
}

// Cart requests time out in 20s, but restoring a previous guest merge can also
// wait on another tab's Web Lock. Race only readiness, never a mutation or save.
async function readyForCleanup() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      cartReady(),
      new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), 21_000); })
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** An explicit retry can flush a failed member save. Never discard a conflicting edit. */
export async function retryPurchase(snapshot: PurchaseSnapshot, userId?: string): Promise<CartCleanup> {
  try {
    if (!currentOwner(userId)) return "retry";
    if (cartStore.getPersistence() === "temporary") {
      const state = savedCart?.getStatus().state;
      if (state === "load-error" || state === "cleanup-error") {
        // cartReady() below observes the new restore. Reuse any in-flight load.
        void savedCart?.refresh();
      } else if (cartStore.getSaveTarget() === "browser" || state === "save-error") {
        if (!(await cartStore.retrySave()).ok) return "retry";
      }
    }
    return reconcilePurchase(snapshot, userId);
  } catch {
    return "retry";
  }
}

/** Only call after authoritative confirmation. A cart save issue never changes the outcome of payment. */
export async function reconcilePurchase(snapshot: PurchaseSnapshot, userId?: string): Promise<CartCleanup> {
  try {
    if (!currentOwner(userId) || !await readyForCleanup() || !currentOwner(userId)) return "retry";
    const expected = cartStore.getState();
    const { lines, review } = remainingPurchase(snapshot, expected, (slug) => cartStore.getLineRevision(slug));
    if (lines.length !== expected.lines.length) {
      const cart: Cart = { updatedAt: new Date().toISOString(), lines };
      if ((lines.length || snapshot.updatedAt !== expected.updatedAt) && expected.discountCode) {
        cart.discountCode = expected.discountCode;
      }
      const result = await cartStore.mutate({ type: "replace", expected, cart, beforeCommit: async () => currentOwner(userId) });
      if (!result.ok || !currentOwner(userId)) return "retry";
    }
    if (!await flushCart() || !currentOwner(userId)) return "retry";
    return review ? "review" : "updated";
  } catch {
    return "retry";
  }
}
