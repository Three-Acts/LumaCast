import { useEffect, useState, useSyncExternalStore } from "react";
import { useAuth, type AuthContextValue } from "@three-acts/sdk/auth/react";
import { shopApiPaths, type Order } from "@three-acts/sdk/commerce";
import { OrderRefund } from "../account/order-refund";
import { isCollected } from "../checkout/checkout-details";
import { readGuestReceipt, type GuestReceipt } from "../checkout/last-order";
import { OrderSummary } from "../checkout/order-summary";
import { isPaymentAttemptId, readPaymentAttempt } from "../checkout/payment-attempt";
import { PaymentHelp, PaymentReceipt } from "../checkout/payment-receipt";
import { OrderStatusBadge, PaymentStatusBadge } from "../checkout/status-badge";
import { Button } from "../ui/button";
import { Image } from "../ui/image";
import { Notice } from "../ui/notice";
import { Typography } from "../ui/typography";
import { createShopperApiFetch } from "../../lib/api-client";
import { formatPrice } from "../../lib/format";
import { AppProviders } from "../../lib/providers";
import { localPath } from "../../lib/locale";
import { fill, rich } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";

type CheckoutIdentity = Pick<AuthContextValue, "status" | "user">;

const subscribeToSearch = () => () => {};
const browserSearch = () => window.location.search;
const serverSearch = () => null;

/** Names the page in the states that have no visible headline. */
function StatusHeading() {
  return <h1 className="sr-only">{common.orderStatus}</h1>;
}

function OrderUnavailable() {
  return (
    <>
    <StatusHeading />
    <Notice.Root tone="error" title={text.notFound.title}>
      {rich(text.notFound.note, {
        link: (words) => <a href={localPath("/shop")} className="link-text font-medium">{words}</a>
      })}
      {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY && (
        <>{" "}{rich(text.notFound.accountNote, {
          link: (words) => <a href={localPath("/account")} className="link-text font-medium">{words}</a>
        })}</>
      )}
    </Notice.Root>
    </>
  );
}

function OrderLoading() {
  return <><StatusHeading /><Notice.Root tone="info">{text.loading}</Notice.Root></>;
}

function CheckoutCompleteInner({ status, user }: CheckoutIdentity) {
  const search = useSyncExternalStore(subscribeToSearch, browserSearch, serverSearch);
  if (status === "initializing" || search === null) return <OrderLoading />;

  const params = new URLSearchParams(search);
  const attemptId = params.get("attempt");
  if (attemptId !== null) {
    const attempt = isPaymentAttemptId(attemptId) ? readPaymentAttempt(user?.id, attemptId) : undefined;
    if (!attempt) return <><StatusHeading /><PaymentHelp attemptId={attemptId} userId={user?.id} /></>;
    return (
      <PaymentReceipt
        key={`${user?.id ?? "guest"}:${attemptId}`}
        attempt={attempt}
        userId={user?.id}
      />
    );
  }

  const orderNumber = params.get("order");
  if (!orderNumber) return <OrderUnavailable />;
  if (import.meta.env.SITE_AUTH && status === "authenticated" && user) {
    return import.meta.env.SITE_ORDER_HISTORY
      ? <AccountReceipt key={`${user.id}:${orderNumber}`} orderNumber={orderNumber} userId={user.id} />
      : <OrderUnavailable />;
  }
  const receipt = readGuestReceipt(orderNumber);
  return receipt ? <OrderDetails order={receipt} /> : <OrderUnavailable />;
}

function AccountReceipt({ orderNumber, userId }: { orderNumber: string; userId: string }) {
  const [order, setOrder] = useState<Order | null | undefined>(undefined);

  useEffect(() => {
    const controller = new AbortController();
    const apiFetch = createShopperApiFetch(userId);
    apiFetch<{ order: Order }>(shopApiPaths.order(orderNumber), { signal: controller.signal })
      .then((response) => {
        if (!controller.signal.aborted) setOrder(response.order);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOrder(null);
      });
    return () => controller.abort();
  }, [orderNumber, userId]);

  if (order === undefined) return <OrderLoading />;
  return order ? <OrderDetails order={order} accountOrder={order} /> : <OrderUnavailable />;
}

function OrderDetails({ order, accountOrder }: { order: GuestReceipt; accountOrder?: Order }) {
  // Only direct simulated checkout writes a guest receipt. Account orders
  // require explicit provenance, even on sites currently running a demo.
  const simulated = !accountOrder || accountOrder.simulated === true;
  const refunded = accountOrder && (accountOrder.paymentStatus === "refunded" || accountOrder.paymentStatus === "partially_refunded")
    ? accountOrder : null;
  const closed = refunded || order.status === "cancelled" || order.paymentStatus === "failed";
  const cancelledBeforePayment = order.status === "cancelled" && order.paymentStatus === "awaiting";
  return (
    <div className="flex flex-col gap-3xl tablet:grid tablet:grid-cols-summary tablet:items-start">
      <div className="flex min-w-0 flex-col gap-2xl">
        <div className="flex flex-col gap-sm border-b border-line pb-xl">
          <Typography.Title as="h1">{closed ? common.orderDetails : fill(text.orderConfirmed, { number: order.orderNumber })}</Typography.Title>
          <p className="wrap-anywhere text-body text-ink">
            {closed ? fill(text.order, { number: order.orderNumber }) :
              accountOrder && !simulated ? fill(text.thanks, { name: accountOrder.customerName.split(/\s+/)[0] }) :
                order.paymentStatus === "awaiting" ? text.demoUnpaid : common.demoPayment}
          </p>
          <div className="flex flex-wrap items-center gap-xs">
            {order.status !== order.paymentStatus && (!refunded || order.status !== "paid") && (
              <OrderStatusBadge status={order.status} simulated={cancelledBeforePayment && simulated} />
            )}
            {refunded ? <OrderRefund order={refunded} /> : !cancelledBeforePayment && (
              <PaymentStatusBadge paymentStatus={order.paymentStatus} paymentMethod={order.paymentMethod} simulated={simulated} />
            )}
          </div>
        </div>

        <div className="flex flex-col gap-md">
          <h2 className="text-h3 font-medium tracking-ui text-ink">{text.itemsTitle}</h2>
          <ul className="flex flex-col divide-y divide-line-strong border border-line-strong rounded-card bg-surface">
            {order.items.map((item) => (
              <li key={item.slug} className="flex items-center gap-md p-md">
                <span className="flex size-5xl shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block">
                  {item.image ? (
                    <Image src={item.image} alt={item.title} width={128} height={128} className="size-full object-cover" />
                  ) : (
                    <span aria-hidden="true" className="text-small text-ink">
                      {common.noImage}
                    </span>
                  )}
                </span>
                <div className="flex min-w-0 flex-1 flex-col gap-3xs wrap-anywhere">
                  <span className="text-body font-medium text-ink">{item.title}</span>
                  <span className="text-small text-ink">
                    {fill(text.itemQuantity, { quantity: item.quantity, price: formatPrice(item.unitPrice, item.currency) })}
                  </span>
                </div>
                <span className="shrink-0 text-body font-medium text-ink">{formatPrice(item.lineTotal, item.currency)}</span>
              </li>
            ))}
          </ul>
        </div>

        {accountOrder ? (
          <div className="grid gap-lg tablet:grid-cols-2">
            <div className="flex flex-col gap-sm">
              <h2 className="text-h3 font-medium tracking-ui text-ink">
                {isCollected(accountOrder) ? common.collection : accountOrder.billing ? common.deliveryAddress : common.billingAddress}
              </h2>
              {isCollected(accountOrder) ? <p className="text-body text-ink">{text.collectionNote}</p> : (
                <address className="not-italic text-body text-ink wrap-anywhere">
                  {accountOrder.shippingName}<br />
                  {accountOrder.shippingAddress}<br />
                  {accountOrder.shippingCity}, {accountOrder.shippingPostalCode}<br />
                  {accountOrder.shippingCountry}
                </address>
              )}
            </div>
            {accountOrder.billing && (
              <div className="flex flex-col gap-sm">
                <h2 className="text-h3 font-medium tracking-ui text-ink">{common.billingAddress}</h2>
                <address className="not-italic text-body text-ink wrap-anywhere">
                  {accountOrder.billing.name}<br />
                  {accountOrder.billing.address}<br />
                  {accountOrder.billing.city}, {accountOrder.billing.postalCode}<br />
                  {accountOrder.billing.country}
                </address>
              </div>
            )}
          </div>
        ) : isCollected(order) ? (
          <div className="flex flex-col gap-sm">
            <h2 className="text-h3 font-medium tracking-ui text-ink">{common.collection}</h2>
            <p className="text-body text-ink">{text.collectionNote}</p>
          </div>
        ) : null}
        {!accountOrder && import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY ? (
          <Notice.Root tone="info" title={text.keepNumberTitle}>
            {rich(text.keepNumberNote, {
              link: (words) => <a href={localPath("/sign-up")} className="link-text font-medium">{words}</a>
            })}
          </Notice.Root>
        ) : null}

        <div className="flex flex-wrap gap-sm">
          <Button.Link href="/shop" size="lg">
            {common.actions.continueShopping}
          </Button.Link>
          {import.meta.env.SITE_AUTH && import.meta.env.SITE_ORDER_HISTORY && accountOrder && (
            <Button.Link href="/account" variant="secondary" size="lg">
              {common.actions.viewOrders}
            </Button.Link>
          )}
        </div>
      </div>

      <OrderSummary breakdown={order} discountCode={order.discountCode || undefined} />
    </div>
  );
}

/** Signed-in shoppers see the API-authorised order. Guests see their tab's minimal receipt. */
function CheckoutCompleteSession() {
  const { user, status } = useAuth();
  return <CheckoutCompleteInner status={status} user={user} />;
}

export function CheckoutComplete() {
  return (
    <AppProviders auth>
      {import.meta.env.SITE_AUTH ? <CheckoutCompleteSession /> : <CheckoutCompleteInner status="anonymous" user={null} />}
    </AppProviders>
  );
}

export default CheckoutComplete;
