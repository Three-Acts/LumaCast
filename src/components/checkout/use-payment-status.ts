import { useEffect, useReducer, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { getCheckoutStatus, type HostedCheckoutResponse } from "@three-acts/sdk/commerce";
import { createShopperApiFetch } from "../../lib/api-client";
import { apiFetch as guestApiFetch } from "../../lib/public-api-client";
import { sessionStore } from "../../lib/session-store";
import { finishGuestRetry } from "./guest-retry";
import { readPaymentAttempt, settlePaymentAttempt, type BoundPayment } from "./payment-attempt";
import { reconcilePurchase, retryPurchase, type CartCleanup } from "./purchased-lines";

type Payment = HostedCheckoutResponse["payment"];
type Status = {
  payment?: Payment;
  activity: "checking" | "waiting" | "stopped";
  checkedAt?: number;
  unbound?: boolean;
  cleanup?: CartCleanup;
};

export function nextCheckDelay(reads: number, failures: number) {
  if (reads >= 10 || failures >= 4) return;
  return 2500 * (2 ** Math.max(0, failures - 1));
}

/** A return is only a reason to read the ledger. Never submit checkout from here. */
export function usePaymentStatus(attempt: BoundPayment, userId?: string) {
  const { attemptId, idempotencyKey } = attempt;
  const [status, setStatus] = useState<Status>({ activity: "checking" });
  const [revision, checkAgain] = useReducer((value: number) => value + 1, 0);

  useEffect(() => {
    const controller = new AbortController();
    const request = import.meta.env.SITE_AUTH && userId ? createShopperApiFetch(userId) : guestApiFetch;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let reads = 0;
    let failures = 0;
    let busy = false;
    let terminal = false;

    function active() {
      return !controller.signal.aborted && (!import.meta.env.SITE_AUTH || sessionStore.getState()?.user.id === userId);
    }

    async function finish(payment: Payment) {
      if (payment.status === "pending" || !active()) return;
      const binding = readPaymentAttempt(userId, attemptId);
      if (!binding || binding.idempotencyKey !== idempotencyKey) {
        setStatus({ activity: "stopped", unbound: true });
        return;
      }
      const paid = payment.status === "paid";
      const needsCleanup = paid && !binding.replaced && binding.snapshot && (!binding.settled || binding.cleanup === "retry");
      const cleanup = paid ? needsCleanup ? "retry" : binding.cleanup ?? "review" : undefined;
      settlePaymentAttempt(userId, attemptId, cleanup);
      // Draft storage and cart synchronization are never part of payment verification.
      if (paid) setStatus({ activity: "stopped", payment, cleanup: needsCleanup ? undefined : cleanup });
      if (!userId) {
        try { await finishGuestRetry(attemptId, payment.status); } catch { /* Optional local draft. */ }
      }
      if (!active()) return;
      if (!paid) setStatus({ activity: "stopped", payment });
      if (needsCleanup && binding.snapshot) {
        const result = await reconcilePurchase(binding.snapshot, userId);
        if (!active()) return;
        settlePaymentAttempt(userId, attemptId, result);
        setStatus({ activity: "stopped", payment, cleanup: result });
      }
    }

    async function check() {
      if (!active() || busy || terminal || document.visibilityState === "hidden") return;
      busy = true;
      clearTimeout(timer);
      setStatus((last) => ({ ...last, activity: "checking" }));
      reads++;
      let payment: Payment | undefined;
      try {
        const result = await getCheckoutStatus(request, attemptId, { idempotencyKey, signal: controller.signal });
        if (!active()) return;
        const confirmed = result.payment;
        if (confirmed.attemptId !== attemptId || !["pending", "paid", "failed", "expired"].includes(confirmed.status) ||
            (confirmed.status === "paid" && !confirmed.orderNumber)) throw new Error("Invalid payment status.");
        failures = 0;
        payment = confirmed;
      } catch (error) {
        if (!active()) return;
        if (error instanceof ApiRequestError && [401, 403, 404].includes(error.status ?? 0)) {
          terminal = true;
          setStatus({ activity: "stopped", unbound: true });
          return;
        }
        failures++;
      }
      busy = false;
      if (payment && payment.status !== "pending") {
        terminal = true;
        await finish(payment);
        return;
      }
      const delay = nextCheckDelay(reads, failures);
      setStatus({ payment, checkedAt: Date.now(), activity: delay ? "waiting" : "stopped" });
      if (delay) timer = setTimeout(() => void check(), delay);
    }

    function resume() {
      if (document.visibilityState === "hidden") {
        clearTimeout(timer);
        return;
      }
      // After exhaustion an app switch triggers one read, not another ten.
      void check();
    }
    function restore(event: PageTransitionEvent) {
      if (event.persisted) resume();
    }

    void Promise.resolve().then(check);
    window.addEventListener("online", resume);
    window.addEventListener("pageshow", restore);
    document.addEventListener("visibilitychange", resume);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      window.removeEventListener("pageshow", restore);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [attemptId, idempotencyKey, revision, userId]);

  async function retryCart() {
    if (status.payment?.status !== "paid" || status.cleanup !== "retry") return;
    const binding = readPaymentAttempt(userId, attemptId);
    if (!binding?.snapshot || binding.idempotencyKey !== idempotencyKey || binding.replaced) {
      setStatus({ ...status, cleanup: "review" });
      return;
    }
    setStatus({ ...status, cleanup: undefined });
    const cleanup = await retryPurchase(binding.snapshot, userId);
    if (import.meta.env.SITE_AUTH && sessionStore.getState()?.user.id !== userId) return;
    settlePaymentAttempt(userId, attemptId, cleanup);
    setStatus({ ...status, cleanup });
  }

  return { ...status, checkAgain, retryCart };
}
