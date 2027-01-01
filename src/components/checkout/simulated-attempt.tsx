import { useEffect, useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { startCheckout, type CheckoutRequest } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { sessionStore } from "../../lib/session-store";
import { siteStorageScope } from "../../lib/website-env";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { readGuestReceipt, writeGuestReceipt } from "./last-order";
import { isPaymentAttemptId } from "./payment-attempt";
import { isPurchaseSnapshot, reconcilePurchase, retryPurchase, snapshotPurchase, type PurchaseSnapshot } from "./purchased-lines";
import { localPath } from "../../lib/locale";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";

type Retry = () => Promise<void>;
type ReviewChange = (error: unknown) => boolean;
type Outcome =
  | { kind: "uncertain"; mode: "hosted" | "simulated"; retry: Retry; repeated?: boolean; total?: string; reviewChange?: ReviewChange }
  | { kind: "rejected"; message: string }
  | { kind: "confirmed"; orderNumber: string; awaitingEft: boolean; receipt?: string; cart?: "saving" | "review" | "retry"; retry?: Retry };

type Binding = { digest: string; key: string; snapshot: PurchaseSnapshot };

export function isUncertainSubmission(error: unknown): boolean {
  return error instanceof ApiRequestError && error.code !== "payment_unavailable" &&
    (error.kind !== "api" || (error.status ?? 0) >= 500 || error.status === 408);
}

function savedAttempt(storageKey: string): Binding | undefined {
  try {
    const raw = window.sessionStorage.getItem(storageKey);
    const stored = raw && JSON.parse(raw);
    if (stored && isPaymentAttemptId(stored.key) && isPurchaseSnapshot(stored.snapshot)) return stored;
  } catch {
    // If storage is unavailable the populated form can still retry in memory.
  }
}

/** The original fields stay in this mounted form only. A reload can match an
 * identical request without writing contact details or notes to storage. */
export async function prepareSimulation(request: CheckoutRequest, userId: string | undefined, updatedAt: string) {
  const snapshot = snapshotPurchase(request.lines, updatedAt);
  const storageKey = `three-acts:simulated:v1${siteStorageScope}:${userId ? `shopper:${encodeURIComponent(userId)}` : "guest"}`;
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(request)));
  const digest = Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const prior = savedAttempt(storageKey);
  const binding = prior?.digest === digest ? prior : { digest, key: crypto.randomUUID(), snapshot };
  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify(binding));
  } catch { /* The retry closure retains the exact key in this tab. */ }

  return {
    ...binding,
    finish() {
      try {
        if (savedAttempt(storageKey)?.key === binding.key) window.sessionStorage.removeItem(storageKey);
      } catch { /* Do not lose an acknowledged order if storage has been disabled. */ }
    }
  };
}

export function useCheckoutRecovery(userId: string | undefined) {
  const [state, setState] = useState<{ owner?: string; outcome: Outcome }>();
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const notice = useRef<HTMLDivElement>(null);
  const outcome = state?.owner === userId ? state?.outcome : undefined;
  const active = () => !import.meta.env.SITE_AUTH || sessionStore.getState()?.user.id === userId;

  useEffect(() => {
    if (outcome) notice.current?.focus();
  }, [outcome]);

  function show(next: Outcome) {
    if (active()) setState({ owner: userId, outcome: next });
  }

  function holdForRetry(retry: Retry, mode: "hosted" | "simulated", reviewChange?: ReviewChange, quote?: CheckoutRequest["acceptedQuote"]) {
    const total = quote ? formatMoney(quote.totalMinor / 100, quote.currency) : undefined;
    show({ kind: "uncertain", mode, retry, total, reviewChange });
  }

  async function submitSimulatedCheckout(
    apiFetch: Parameters<typeof startCheckout>[0], request: CheckoutRequest,
    owner: string | undefined, updatedAt: string, reviewChange?: ReviewChange
  ) {
    const original = structuredClone(request);
    setState(undefined);
    const binding = await prepareSimulation(original, owner, updatedAt);
    if (owner !== userId || !active()) return;

    async function send() {
      if (!active()) return;
      const result = await startCheckout(apiFetch, original, { idempotencyKey: `simulated:${binding.key}` });
      if (!active()) return;
      if (!("order" in result) || !result.order?.orderNumber) {
        throw new ApiRequestError("unreadable", "missing_receipt", "The demo order reference was missing.");
      }

      const { order } = result;
      const { orderNumber } = order;
      const awaitingEft = order.paymentMethod === "eft" && order.paymentStatus === "awaiting";
      binding.finish();
      show({ kind: "confirmed", orderNumber, awaitingEft, cart: "saving" });
      if (!owner) writeGuestReceipt(order);
      const canRead = owner ? import.meta.env.SITE_ORDER_HISTORY : Boolean(readGuestReceipt(orderNumber));
      const receipt = canRead ? `/checkout/complete?order=${encodeURIComponent(orderNumber)}` : undefined;

      async function cleanCart(retrying = false) {
        if (!active()) return;
        const cart = await (retrying ? retryPurchase : reconcilePurchase)(binding.snapshot, owner);
        if (!active()) return;
        if (cart === "updated" && receipt) {
          window.location.assign(localPath(receipt));
          return;
        }
        show({
          kind: "confirmed", orderNumber, awaitingEft, receipt, cart: cart === "updated" ? undefined : cart,
          retry: cart === "retry" ? () => cleanCart(true) : undefined
        });
      }

      await cleanCart();
    }

    try {
      await send();
    } catch (error) {
      if (!isUncertainSubmission(error)) throw error;
      holdForRetry(send, "simulated", reviewChange, original.acceptedQuote);
    }
  }

  async function retry() {
    if (running.current || !active() || !outcome || outcome.kind === "rejected" || !outcome.retry) return;
    running.current = true;
    setBusy(true);
    try {
      await outcome.retry();
    } catch (error) {
      if (!active()) return;
      if (outcome.kind === "confirmed") show(outcome);
      else if (isUncertainSubmission(error)) show({ ...outcome, repeated: true });
      else if (outcome.reviewChange?.(error)) setState(undefined);
      else show({ kind: "rejected", message: error instanceof Error ? error.message : text.unconfirmed.rejected });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  const recovery = outcome && (
    <div ref={notice} tabIndex={-1} className="focus-ring flex flex-col gap-md">
      {outcome.kind === "rejected" && (
        <Notice.Root tone="error">
          {platformMessage(outcome.message)}
          <div className="mt-xs flex flex-wrap gap-md">
            <a href={localPath("/cart")} className="link-text font-medium">{common.actions.reviewCart}</a>
            <button type="button" className="link-text font-medium" onClick={() => setState(undefined)}>{common.actions.dismiss}</button>
          </div>
        </Notice.Root>
      )}
      {outcome.kind === "uncertain" && (
        <>
          <Notice.Root title={outcome.repeated ? text.unconfirmed.repeatedTitle : text.unconfirmed.title}>
            {outcome.total && <p className="mb-xs font-medium">{fill(text.unconfirmed.originalTotal, { total: outcome.total })}</p>}
            {text.unconfirmed.note}
          </Notice.Root>
          <div className="flex flex-wrap gap-sm">
            <Button.Root type="button" onClick={retry} loading={busy}>
              {outcome.mode === "hosted" ? text.unconfirmed.retryPayment : text.unconfirmed.retryOrder}
            </Button.Root>
            <Button.Link href="/contact#order-help" target="_blank" rel="noopener" variant="secondary">{common.actions.contactSupport}</Button.Link>
          </div>
        </>
      )}
      {outcome.kind === "confirmed" && (
        <>
          <Notice.Root tone="success" title={fill(text.orderConfirmed, { number: outcome.orderNumber })}>
            {text.placed.note}
            <p className="mt-xs">
              {outcome.awaitingEft ? text.placed.awaitingEft : common.demoPayment}
            </p>
          </Notice.Root>
          {outcome.cart === "saving" ? <p role="status">{common.cart.updating}</p> : outcome.cart && (
            <Notice.Root>{outcome.cart === "retry"
              ? text.placed.cartFailed
              : text.placed.cartReview}</Notice.Root>
          )}
          <div className="flex flex-wrap gap-sm">
            {outcome.retry && <Button.Root type="button" onClick={retry} loading={busy}>{common.cart.retryUpdate}</Button.Root>}
            {outcome.cart && outcome.cart !== "saving" && <Button.Link href="/cart" variant="secondary">{common.actions.reviewCart}</Button.Link>}
            {outcome.receipt && <Button.Link href={outcome.receipt} variant="secondary">{text.placed.viewOrder}</Button.Link>}
            {!outcome.receipt && !outcome.cart && <Button.Link href="/shop" variant="secondary">{common.actions.continueShopping}</Button.Link>}
          </div>
        </>
      )}
    </div>
  );

  return { submitSimulatedCheckout, recovery, unresolved: Boolean(outcome && outcome.kind !== "rejected"), holdForRetry };
}
