import { useEffect, useState, useSyncExternalStore } from "react";
import { Notice } from "../ui/notice";
import { isPaymentAttemptId, outstandingPayment, paymentWarning, readPaymentAttempt } from "./payment-attempt";
import { PaymentHelp, PaymentReceipt } from "./payment-receipt";
import { localPath } from "../../lib/locale";
import common from "../../text/common.json";
import text from "../../text/order.json";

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
    <Notice.Root title={sameTab ? text.earlierPayment.title : text.earlierPayment.otherTabTitle}>
      <p>{sameTab ? text.earlierPayment.note : text.earlierPayment.otherTabNote}</p>
      <div className="mt-xs flex flex-wrap gap-md">
        {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY &&
          <a className="link-text font-medium" href={localPath("/account")}>{common.actions.viewOrders}</a>}
        <a className="link-text font-medium" href={localPath("/contact#order-help")}>{common.actions.contactSupport}</a>
        {surface === "checkout" &&
          <button type="button" className="link-text font-medium" onClick={() => setEntry({})}>
            {text.earlierPayment.continue}
          </button>}
      </div>
    </Notice.Root>
  );
}
