import type { Order, OrderPaymentStatus, OrderStatus } from "@three-acts/sdk/commerce";
import { formatCount, formatDate, formatMoney, formatPrice } from "../../lib/format";
import { fill, rich } from "../../lib/text";
import accountText from "../../text/account.json";
import common from "../../text/common.json";
import { isCollected } from "../checkout/checkout-details";
import { OrderAmounts } from "../checkout/order-summary";
import { OrderStatusBadge, PaymentStatusBadge } from "../checkout/status-badge";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Notice } from "../ui/notice";
import { LicenceCentre } from "./licence-centre";
import { OrderRefund } from "./order-refund";

const text = accountText.orders;

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  paid: "success",
  fulfilled: "accent",
  shipped: "accent",
  refunded: "neutral",
  cancelled: "danger"
};

type PaymentWithoutRefund = Exclude<OrderPaymentStatus, "partially_refunded" | "refunded">;

const PAYMENT_TONE: Record<PaymentWithoutRefund, BadgeTone> = {
  awaiting: "warning",
  authorized: "neutral",
  paid: "success",
  failed: "danger"
};

const PAYMENT_LABEL: Record<PaymentWithoutRefund, string> = {
  ...text.payment,
  failed: common.status.paymentFailed
};

function OrderBadges({ order }: { order: Order }) {
  const { status, paymentStatus } = order;
  if (status === "cancelled" && paymentStatus === "awaiting") {
    return <OrderStatusBadge status={status} simulated={order.simulated === true} />;
  }
  const refunded = paymentStatus === "refunded" || paymentStatus === "partially_refunded";
  const showStatus = status !== paymentStatus && !(refunded && (status === "paid" || status === "refunded"));
  return (
    <>
      {showStatus && (
        <Badge.Root tone={STATUS_TONE[status]}>{common.status[status]}</Badge.Root>
      )}
      {refunded ? (
        <OrderRefund order={order} />
      ) : order.simulated === true ? (
        <PaymentStatusBadge paymentStatus={paymentStatus} paymentMethod={order.paymentMethod} simulated />
      ) : (
        <Badge.Root tone={PAYMENT_TONE[paymentStatus]}>{PAYMENT_LABEL[paymentStatus]}</Badge.Root>
      )}
    </>
  );
}

export type OrderHistory = { status: "loading" } | { status: "error" } | { status: "loaded"; orders: Order[] };
type OrdersPanelProps = { history: OrderHistory; onRetry: () => void };

/** Account page "Orders" tab: every order for the signed-in customer, newest first (the API already sorts), each a bordered row expandable for its line items. */
export function OrdersPanel({ history, onRetry }: OrdersPanelProps) {
  const orders = history.status === "loaded" ? history.orders : null;
  return (
    <div className="flex flex-col gap-xl">
      <h2 className="text-h3 font-medium text-ink">{text.title}</h2>

      {import.meta.env?.PUBLIC_LICENCE_PILOT === "1" && import.meta.env.SITE_COMMERCE && orders && (
        <LicenceCentre orders={orders} />
      )}

      {history.status === "loading" && <p role="status" className="text-body text-ink">{text.loading}</p>}
      {history.status === "error" && (
        <Notice.Root tone="error">
          {text.loadError}
          <Button.Root onClick={onRetry} className="ms-sm" size="sm" variant="secondary">
            {common.actions.retry}
          </Button.Root>
        </Notice.Root>
      )}

      {orders !== null && orders.length === 0 && (
        <EmptyState.Root
          title={text.emptyTitle}
          description={text.emptyDescription}
          action={import.meta.env?.SITE_COMMERCE ? (
            <Button.Link href="/shop" size="sm">
              {text.shopLink}
            </Button.Link>
          ) : undefined}
        />
      )}

      {orders !== null && orders.length > 0 && (
        <ul className="flex flex-col gap-md">
          {orders.map((order) => (
            <li key={order.id} className="border border-line-strong rounded-card bg-surface">
              <details className="group">
                <summary className="focus-ring flex cursor-pointer list-none flex-col gap-sm px-lg py-md min-landscape:flex-row min-landscape:items-center min-landscape:justify-between [&::-webkit-details-marker]:hidden">
                  <div className="flex flex-col gap-2xs">
                    <span className="break-all font-medium text-ink">{order.orderNumber}</span>
                    <span className="text-small text-ink">
                      {formatCount(text.placed, order.itemCount, { date: formatDate(order.placedAt) })}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-xs">
                    <OrderBadges order={order} />
                    <span className="inline-flex items-center gap-xs text-body font-medium text-ink">
                      {order.refundedTotal
                        ? fill(text.originalAmount, { amount: formatMoney(order.total, order.currency) })
                        : formatMoney(order.total, order.currency)}
                      <svg
                        aria-hidden="true"
                        viewBox="0 0 20 20"
                        className="size-md shrink-0 text-ink transition-transform group-open:rotate-180"
                      >
                        <path d="M5 7.5l5 5 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" fill="none" />
                      </svg>
                    </span>
                  </div>
                </summary>
                <div className="border-t border-line px-lg py-md">
                  {order.trackingNumber && (
                    <p className="mb-sm wrap-anywhere text-small text-ink">
                      {rich(text.tracking, { number: () => <span className="font-medium">{order.trackingNumber}</span> })}
                    </p>
                  )}
                  {isCollected(order) && <p className="mb-sm text-small text-ink">{common.collection}</p>}
                  <ul className="flex flex-col gap-xs">
                    {order.items.map((item) => (
                      <li key={item.slug} className="flex items-center justify-between gap-md text-body text-ink">
                        <span className="wrap-anywhere">
                          {item.title} <span className="whitespace-nowrap">× {item.quantity}</span>
                        </span>
                        <span className="shrink-0">{formatPrice(item.lineTotal, item.currency)}</span>
                      </li>
                    ))}
                  </ul>
                  {(order.discountTotal > 0 || order.shippingTotal > 0 || order.taxTotal > 0) && (
                    <div className="mt-md flex flex-col gap-md">
                      <OrderAmounts
                        breakdown={order}
                        discountCode={order.discountCode}
                        totalLabel={order.refundedTotal ? common.totals.original : common.totals.total}
                      />
                    </div>
                  )}
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default OrdersPanel;
