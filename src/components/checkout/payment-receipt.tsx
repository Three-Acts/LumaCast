import { useState, useSyncExternalStore } from "react";
import type { CartLine } from "@three-acts/sdk/commerce";
import { useCart } from "@three-acts/sdk/commerce/react";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { Typography } from "../ui/typography";
import { HostedReceipt } from "./hosted-receipt";
import {
  isPaymentAttemptId, paymentStatusPath, readPaymentAttempt, replacePaymentAttempt, safePaymentRedirect, type BoundPayment
} from "./payment-attempt";
import { usePaymentStatus } from "./use-payment-status";
import { getCatalogue, getStaticCatalogue, subscribeCatalogue } from "./product-catalogue";

const link = "focus-ring font-medium underline underline-offset-sm";
const actions = "mt-xs flex flex-wrap items-center gap-md";

export function PaymentHelp({ attemptId, userId }: { attemptId?: string; userId?: string }) {
  const next = isPaymentAttemptId(attemptId) ? paymentStatusPath(attemptId) : "/account";
  return (
    <Notice.Root title="Check your payment before trying again">
      <p>Return to the tab where you started checkout. If you paid while signed in, use the same account there.</p>
      <p className="mt-xs">For help, contact us from your checkout email with the payment date, amount and currency. Don’t send card details.</p>
      <div className={actions}>
        {import.meta.env.SITE_AUTH && !userId && isPaymentAttemptId(attemptId) &&
          <a className={link} href={`/sign-in?${new URLSearchParams({ next })}`}>Sign in to check payment</a>}
        {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY &&
          <a className={link} href="/account">View your orders</a>}
        <a className={link} href="/contact#order-help">Contact support</a>
        <a className={link} href="/cart">Review cart</a>
      </div>
    </Notice.Root>
  );
}

function ReplacePayment({ attemptId, userId }: { attemptId: string; userId?: string }) {
  const [failed, setFailed] = useState(false);
  function replace() {
    if (!replacePaymentAttempt(userId, attemptId)) return setFailed(true);
    window.location.assign("/checkout");
  }
  if (failed) return <p role="alert">We couldn’t save your choice. Check this payment before trying again.</p>;
  return (
    <details className="mt-md border-t border-line pt-md">
      <summary className="focus-ring cursor-pointer font-medium">Start a different checkout</summary>
      <p className="mt-xs">The previous payment could still go through. A new checkout won’t cancel it. Check that you haven’t paid before continuing.</p>
      <button className={`mt-xs ${link}`} type="button" onClick={replace}>I’ve checked, start a new checkout</button>
    </details>
  );
}

function ProductLinks({ lines, showQuantity }: { lines: CartLine[]; showQuantity?: boolean }) {
  const { products, status } = useSyncExternalStore(subscribeCatalogue, getCatalogue, getStaticCatalogue);
  if (!products && status === "checking") return <p role="status">Checking products…</p>;
  return (
    <ul className="mt-xs flex flex-col gap-xs">
      {lines.map(({ slug, productId, sku, quantity }) => {
        const product = products?.get(slug);
        const unavailable = products && (!product || (productId && product.id !== productId) || (sku && product.sku !== sku));
        return (
          <li key={slug} className="wrap-anywhere">
            {unavailable ? `${slug} is no longer available.` :
              <a className={link} href={`/shop/${encodeURIComponent(slug)}`}>{product?.title || slug}</a>}
            {showQuantity && ` × ${quantity}`}
          </li>
        );
      })}
    </ul>
  );
}

type Props = { attempt: BoundPayment; userId?: string; surface?: "return" | "checkout" | "cart" };

export function PaymentReceipt({ attempt, userId, surface = "return" }: Props) {
  const { attemptId } = attempt;
  const { lines: remaining } = useCart();
  const [showProducts, setShowProducts] = useState(false);
  const { payment, checkedAt, activity, checkAgain, unbound, cleanup, retryCart } = usePaymentStatus(attempt, userId);
  const checking = activity === "checking";
  const replaced = attempt.replaced || readPaymentAttempt(userId, attemptId)?.replaced;
  if (unbound) return <PaymentHelp attemptId={attemptId} userId={userId} />;
  if (payment?.status === "paid") {
    const lines = attempt.snapshot?.lines ?? [];
    const details = import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY && userId && payment.orderNumber
      ? `/checkout/complete?order=${encodeURIComponent(payment.orderNumber)}` : undefined;
    const review = surface !== "cart" && (remaining.length > 0 || cleanup !== "updated");
    return (
      <div className="flex flex-col gap-lg">
        <div role="status" className="flex flex-col gap-xs">
          <Typography.Title as={surface === "return" ? "h1" : "h2"}>{payment.refund ? "Order details" : "Order confirmed"}</Typography.Title>
          <p className="wrap-anywhere text-body text-ink">Order {payment.orderNumber}</p>
        </div>
        <HostedReceipt payment={payment} />
        {replaced ? (
          <Notice.Root title="This earlier payment went through">
            We left your cart unchanged. Check any other payments and <a className={link} href="/contact">contact support</a> if you paid twice.
          </Notice.Root>
        ) : !cleanup ? <p role="status">Updating your cart…</p> : cleanup === "retry" ? (
          <Notice.Root title="We couldn’t update your cart">
            <p>Your order is confirmed. Review your cart before paying again.</p>
            <button type="button" className={link} onClick={retryCart}>Retry cart update</button>
          </Notice.Root>
        ) : cleanup === "review" ? (
          <Notice.Root title="Check the items still in your cart">We kept items we couldn’t match with certainty. Do you still want them?</Notice.Root>
        ) : null}
        {surface !== "cart" && !replaced && (cleanup === "updated" || cleanup === "review") && remaining.length > 0 && (
          <div>
            <p className="font-medium">Still in your cart</p>
            <ProductLinks lines={remaining} showQuantity />
          </div>
        )}
        <div className="flex flex-wrap gap-sm">
          {review && <Button.Link href="/cart">Review cart</Button.Link>}
          {details && <Button.Link href={details} variant={review ? "secondary" : "primary"}>View order details</Button.Link>}
          {surface === "cart" && <a className={link} href={paymentStatusPath(attemptId)}>View payment</a>}
          <Button.Link href="/shop" variant={details || review ? "secondary" : "primary"}>Continue shopping</Button.Link>
        </div>
        {cleanup === "updated" && !replaced && lines.length > 0 && (
          <details onToggle={(event) => setShowProducts(event.currentTarget.open)}>
            <summary className="focus-ring cursor-pointer font-medium">Buy again</summary>
            {showProducts && <ProductLinks lines={lines} />}
          </details>
        )}
      </div>
    );
  }
  if (payment?.status === "failed" || payment?.status === "expired") {
    return (
      <Notice.Root title={payment.status === "expired" ? "Payment session expired" : "Payment failed"}>
        <a href="/checkout" className={link}>Return to checkout</a> to try again.
      </Notice.Root>
    );
  }

  if (!checkedAt) return <Notice.Root tone="info">Checking payment status…</Notice.Root>;
  const resume = !replaced && payment?.status === "pending" ? safePaymentRedirect(payment.redirectUrl) : undefined;
  const uncertain = payment && !resume && !replaced;
  const title = replaced ? "You replaced this checkout" : !payment ? "We couldn’t check your payment" :
    uncertain ? "We’re checking whether your payment started" :
      surface === "return" ? "Payment confirmation pending" : "Check your previous payment";
  return (
    <Notice.Root title={title}>
      <p>{replaced ? "This earlier session could still be open. Check your payments before paying again." :
        resume ? "If you already paid, wait for confirmation. Otherwise you can return to the payment page." :
          "Please don’t pay again. Check the status here or contact support."}</p>
      {uncertain && <p className="mt-xs">Payment reference <span className="block select-all wrap-anywhere font-mono text-small">{attemptId}</span></p>}
      <p className="mt-xs text-small">
        Last checked at <time dateTime={new Date(checkedAt).toISOString()}>{new Date(checkedAt).toLocaleTimeString()}</time>.{" "}
        {checking ? "Checking now…" : activity === "waiting" ? "We’ll check again automatically." : "Automatic checks have stopped."}
      </p>
      <div className={actions}>
        <Button.Root type="button" size="sm" aria-disabled={checking} onClick={() => { if (!checking) checkAgain(); }}>Check again</Button.Root>
        {resume && <a href={resume} aria-disabled={checking} onClick={(event) => { if (checking) event.preventDefault(); }} className={link}>Return to payment</a>}
      </div>
      <div className={actions}>
        <a href="/contact#order-help" className={link}>Contact support</a>
        {surface === "return" && <a href="/cart" className={link}>Review cart</a>}
      </div>
      {surface === "checkout" && resume && <ReplacePayment attemptId={attemptId} userId={userId} />}
    </Notice.Root>
  );
}
