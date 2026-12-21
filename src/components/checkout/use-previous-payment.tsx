import { useEffect, useState, useSyncExternalStore } from "react";
import { Notice } from "../ui/notice";
import { isPaymentAttemptId, outstandingPayment, paymentWarning, readPaymentAttempt } from "./payment-attempt";
import { PaymentHelp, PaymentReceipt } from "./payment-receipt";

const subscribe = () => () => {};
const browser = () => true;
const server = () => false;

function readEntry(userId?: string) {
  if (typeof window === "undefined") return {};
  const params = new URLSearchParams(window.location.search);
  const reference = params.has("paymentCanceled") ? params.get("attempt") : null;
  if (reference !== null) {
    return { reference, attempt: isPaymentAttemptId(reference) ? readPaymentAttempt(userId, reference) : undefined };
  }
  return { attempt: outstandingPayment(userId), warning: paymentWarning(userId) };
}

// Freeze the entry while payment settles. Updating the cart can rerender a
// parent before the buyer has read the result. Back restores the page in place.
export function usePreviousPayment(userId: string | undefined, ready: boolean, surface: "cart" | "checkout" = "checkout") {
  const hydrated = useSyncExternalStore(subscribe, browser, server);
  const [entry, setEntry] = useState(() => readEntry(userId));
  useEffect(() => {
    function restore(event: PageTransitionEvent) {
      if (event.persisted) setEntry(readEntry(userId));
    }
    function updateMarker(event: StorageEvent) {
      if (!entry.attempt && event.key?.startsWith("three-acts:payment-in-progress:")) setEntry(readEntry(userId));
    }
    window.addEventListener("pageshow", restore);
    window.addEventListener("storage", updateMarker);
    return () => {
      window.removeEventListener("pageshow", restore);
      window.removeEventListener("storage", updateMarker);
    };
  }, [userId, entry.attempt]);

  if (!hydrated || !ready) return null;
  if (entry.attempt) {
    return <PaymentReceipt key={entry.attempt.attemptId} attempt={entry.attempt} userId={userId} surface={surface} />;
  }
  if (entry.reference !== undefined) return <PaymentHelp attemptId={entry.reference} userId={userId} />;
  if (!entry.warning) return null;
  const sameTab = entry.warning === "here";
  return (
    <Notice.Root title={sameTab ? "A payment may have started" : "A payment may have started in another tab"}>
      <p>{sameTab ? "We couldn’t recover the payment link. Check your email or contact support before paying again." :
        "Check the original tab or your email before paying again."}</p>
      <div className="mt-xs flex flex-wrap gap-md">
        {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY &&
          <a className="focus-ring font-medium underline underline-offset-sm" href="/account">View your orders</a>}
        <a className="focus-ring font-medium underline underline-offset-sm" href="/contact#order-help">Contact support</a>
        {surface === "checkout" &&
          <button type="button" className="focus-ring font-medium underline underline-offset-sm" onClick={() => setEntry({})}>
            I’ve checked, continue to checkout
          </button>}
      </div>
    </Notice.Root>
  );
}
