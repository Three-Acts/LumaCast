import { isRoutableSlug, pagePath } from "../../content/routable";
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
import { localPath } from "../../lib/locale";
import { fill, rich } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";

const link = "link-text font-medium";
const actions = "mt-xs flex flex-wrap items-center gap-md";

export function PaymentHelp({ attemptId, userId }: { attemptId?: string; userId?: string }) {
  const next = isPaymentAttemptId(attemptId) ? paymentStatusPath(attemptId) : "/account";
  return (
    <Notice.Root title={text.help.title}>
      <p>{text.help.sameTab}</p>
      <p className="mt-xs">{text.help.contact}</p>
      <div className={actions}>
        {import.meta.env.SITE_AUTH && !userId && isPaymentAttemptId(attemptId) &&
          <a className={link} href={localPath(`/sign-in?${new URLSearchParams({ next })}`)}>{text.help.signIn}</a>}
        {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY &&
          <a className={link} href={localPath("/account")}>{common.actions.viewOrders}</a>}
        <a className={link} href={localPath("/contact#order-help")}>{common.actions.contactSupport}</a>
        <a className={link} href={localPath("/cart")}>{common.actions.reviewCart}</a>
      </div>
    </Notice.Root>
  );
}

/** A provider can still take a payment after the time limit, so a charge is possible here. */
export function PaymentEnded({ status }: { status: "failed" | "expired" }) {
  return (
    <Notice.Root title={status === "expired" ? text.ended.expiredTitle : common.status.paymentFailed}>
      <p>{rich(text.ended.retry, { link: (words) => <a href={localPath("/checkout")} className={link}>{words}</a> })}</p>
      <p className="mt-xs">{rich(text.ended.charged, { link: (words) => <a href={localPath("/contact#order-help")} className={link}>{words}</a> })}</p>
    </Notice.Root>
  );
}

function ReplacePayment({ attemptId, userId }: { attemptId: string; userId?: string }) {
  const [failed, setFailed] = useState(false);
  function replace() {
    if (!replacePaymentAttempt(userId, attemptId)) return setFailed(true);
    window.location.assign(localPath("/checkout"));
  }
  if (failed) return <p role="alert">{text.replace.failed}</p>;
  return (
    <details className="mt-md border-t border-line pt-md">
      <summary className="focus-ring cursor-pointer font-medium">{text.replace.title}</summary>
      <p className="mt-xs">{text.replace.note}</p>
      <button className={`mt-xs ${link}`} type="button" onClick={replace}>{text.replace.confirm}</button>
    </details>
  );
}

function ProductLinks({ lines, showQuantity }: { lines: CartLine[]; showQuantity?: boolean }) {
  const { products, status } = useSyncExternalStore(subscribeCatalogue, getCatalogue, getStaticCatalogue);
  if (!products && status === "checking") return <p role="status">{text.paid.checkingProducts}</p>;
  return (
    <ul className="mt-xs flex flex-col gap-xs">
      {lines.map(({ slug, productId, sku, quantity }) => {
        const product = products?.get(slug);
        const unavailable = products && (!product || (productId && product.id !== productId) || (sku && product.sku !== sku));
        return (
          <li key={slug} className="wrap-anywhere">
            {unavailable ? fill(text.paid.productGone, { product: slug }) : !isRoutableSlug(slug) ? product?.title || slug :
              <a className={link} href={localPath(pagePath("/shop", slug))}>{product?.title || slug}</a>}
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
  // On the return page these states show no headline, so they still need to name the page.
  const heading = surface === "return" && <h1 className="sr-only">{common.orderStatus}</h1>;
  if (unbound) return <>{heading}<PaymentHelp attemptId={attemptId} userId={userId} /></>;
  if (payment?.status === "paid") {
    const lines = attempt.snapshot?.lines ?? [];
    const details = import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY && userId && payment.orderNumber
      ? `/checkout/complete?order=${encodeURIComponent(payment.orderNumber)}` : undefined;
    const review = surface !== "cart" && (remaining.length > 0 || cleanup !== "updated");
    return (
      <div className="flex flex-col gap-lg">
        <div role="status" className="flex flex-col gap-xs">
          <Typography.Title as={surface === "return" ? "h1" : "h2"}>{payment.refund ? common.orderDetails : text.confirmedTitle}</Typography.Title>
          <p className="wrap-anywhere text-body text-ink">{fill(text.order, { number: payment.orderNumber ?? "" })}</p>
        </div>
        <HostedReceipt payment={payment} />
        {replaced ? (
          <Notice.Root title={text.paid.replacedTitle}>
            {rich(text.paid.replacedNote, { link: (words) => <a className={link} href={localPath("/contact")}>{words}</a> })}
          </Notice.Root>
        ) : !cleanup ? <p role="status">{common.cart.updating}</p> : cleanup === "retry" ? (
          <Notice.Root title={text.paid.cartFailedTitle}>
            <p>{text.paid.cartFailedNote}</p>
            <button type="button" className={link} onClick={retryCart}>{common.cart.retryUpdate}</button>
          </Notice.Root>
        ) : cleanup === "review" ? (
          <Notice.Root title={text.paid.cartReviewTitle}>{text.paid.cartReviewNote}</Notice.Root>
        ) : null}
        {surface !== "cart" && !replaced && (cleanup === "updated" || cleanup === "review") && remaining.length > 0 && (
          <div>
            <p className="font-medium">{text.paid.stillInCart}</p>
            <ProductLinks lines={remaining} showQuantity />
          </div>
        )}
        <div className="flex flex-wrap gap-sm">
          {review && <Button.Link href="/cart">{common.actions.reviewCart}</Button.Link>}
          {details && <Button.Link href={details} variant={review ? "secondary" : "primary"}>{text.paid.viewOrder}</Button.Link>}
          {surface === "cart" && <a className={link} href={localPath(paymentStatusPath(attemptId))}>{text.paid.viewPayment}</a>}
          <Button.Link href="/shop" variant={details || review ? "secondary" : "primary"}>{common.actions.continueShopping}</Button.Link>
        </div>
        {cleanup === "updated" && !replaced && lines.length > 0 && (
          <details onToggle={(event) => setShowProducts(event.currentTarget.open)}>
            <summary className="focus-ring cursor-pointer font-medium">{text.paid.buyAgain}</summary>
            {showProducts && <ProductLinks lines={lines} />}
          </details>
        )}
      </div>
    );
  }
  if (payment?.status === "failed" || payment?.status === "expired") return <>{heading}<PaymentEnded status={payment.status} /></>;

  if (!checkedAt) return <>{heading}<Notice.Root tone="info">{text.checking.loading}</Notice.Root></>;
  const resume = !replaced && payment?.status === "pending" ? safePaymentRedirect(payment.redirectUrl) : undefined;
  const uncertain = payment && !resume && !replaced;
  const title = replaced ? text.checking.replacedTitle : !payment ? text.checking.failedTitle :
    uncertain ? text.checking.uncertainTitle :
      surface === "return" ? text.checking.pendingTitle : text.checking.previousTitle;
  return (
    <>
    {heading}
    <Notice.Root title={title}>
      <p>{replaced ? text.checking.replacedNote :
        resume ? text.checking.pendingNote :
          text.checking.waitNote}</p>
      {uncertain && <p className="mt-xs">{common.paymentReference} <span className="block select-all wrap-anywhere font-mono text-small">{attemptId}</span></p>}
      <p className="mt-xs text-small">
        {rich(text.checking.lastChecked, { time: () => <time dateTime={new Date(checkedAt).toISOString()}>{new Date(checkedAt).toLocaleTimeString()}</time> })}{" "}
        {checking ? text.checking.now : activity === "waiting" ? text.checking.automatic : text.checking.stopped}
      </p>
      <div className={actions}>
        <Button.Root type="button" size="sm" aria-disabled={checking} onClick={() => { if (!checking) checkAgain(); }}>{text.checking.checkAgain}</Button.Root>
        {resume && <a href={localPath(resume)} aria-disabled={checking} onClick={(event) => { if (checking) event.preventDefault(); }} className={link}>{text.checking.returnToPayment}</a>}
      </div>
      <div className={actions}>
        <a href={localPath("/contact#order-help")} className={link}>{common.actions.contactSupport}</a>
        {surface === "return" && <a href={localPath("/cart")} className={link}>{common.actions.reviewCart}</a>}
      </div>
      {surface === "checkout" && resume && <ReplacePayment attemptId={attemptId} userId={userId} />}
    </Notice.Root>
    </>
  );
}
