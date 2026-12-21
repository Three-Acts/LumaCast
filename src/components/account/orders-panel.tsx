import type { Order, OrderPaymentStatus, OrderStatus } from "@three-acts/sdk/commerce";
import { formatDate, formatMoney } from "../../lib/format";
import { OrderAmounts } from "../checkout/order-summary";
import { OrderStatusBadge, PaymentStatusBadge } from "../checkout/status-badge";
import { Badge, type BadgeTone } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Notice } from "../ui/notice";
import { LicenceCentre } from "./licence-centre";
import { OrderRefund } from "./order-refund";

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  paid: "success",
  fulfilled: "accent",
  shipped: "accent",
  refunded: "neutral",
  cancelled: "danger"
};

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  fulfilled: "Fulfilled",
  shipped: "Shipped",
  refunded: "Refunded",
  cancelled: "Cancelled"
};

type PaymentWithoutRefund = Exclude<OrderPaymentStatus, "partially_refunded" | "refunded">;

const PAYMENT_TONE: Record<PaymentWithoutRefund, BadgeTone> = {
  awaiting: "warning",
  authorized: "neutral",
  paid: "success",
  failed: "danger"
};

const PAYMENT_LABEL: Record<PaymentWithoutRefund, string> = {
  awaiting: "Payment awaiting",
  authorized: "Payment authorized",
  paid: "Payment received",
  failed: "Payment failed"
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
        <Badge.Root tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}</Badge.Root>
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
      <h2 className="text-h3 font-medium text-ink">Your purchases</h2>

      {import.meta.env?.PUBLIC_LICENCE_PILOT === "1" && import.meta.env.SITE_COMMERCE && orders && (
        <LicenceCentre orders={orders} />
      )}

      {history.status === "loading" && <p role="status" className="text-body text-ink">Loading your orders…</p>}
      {history.status === "error" && (
        <Notice.Root tone="error">
          We couldn’t load your orders.
          <Button.Root onClick={onRetry} className="ml-sm" size="sm" variant="secondary">
            Retry
          </Button.Root>
        </Notice.Root>
      )}

      {orders !== null && orders.length === 0 && (
        <EmptyState.Root
          title="No orders yet"
          description="Orders linked to this account will show up here with their items and status."
          action={import.meta.env?.SITE_COMMERCE ? (
            <Button.Link href="/shop" size="sm">
              Shop the template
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
                      {formatDate(order.placedAt)} · {order.itemCount} item{order.itemCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-xs">
                    <OrderBadges order={order} />
                    <span className="inline-flex items-center gap-xs text-body font-medium text-ink">
                      {order.refundedTotal ? "Original " : ""}{formatMoney(order.total, order.currency)}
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
                      Tracking number: <span className="font-medium">{order.trackingNumber}</span>
                    </p>
                  )}
                  <ul className="flex flex-col gap-xs">
                    {order.items.map((item) => (
                      <li key={item.slug} className="flex items-center justify-between gap-md text-body text-ink">
                        <span className="wrap-anywhere">
                          {item.title} <span className="whitespace-nowrap">× {item.quantity}</span>
                        </span>
                        <span className="shrink-0">{formatMoney(item.lineTotal, item.currency)}</span>
                      </li>
                    ))}
                  </ul>
                  {(order.discountTotal > 0 || order.shippingTotal > 0 || order.taxTotal > 0) && (
                    <div className="mt-md flex flex-col gap-md">
                      <OrderAmounts
                        breakdown={order}
                        discountCode={order.discountCode}
                        totalLabel={order.refundedTotal ? "Original total" : "Total"}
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
