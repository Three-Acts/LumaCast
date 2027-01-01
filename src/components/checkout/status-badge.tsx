import type { OrderPaymentStatus, OrderStatus, PaymentMethod } from "@three-acts/sdk/commerce";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";
import { Badge, type BadgeTone } from "../ui/badge";

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: common.status.pending,
  paid: common.status.paid,
  fulfilled: common.status.fulfilled,
  shipped: common.status.shipped,
  refunded: common.status.refunded,
  cancelled: common.status.cancelled
};

const STATUS_TONE: Record<OrderStatus, BadgeTone> = {
  pending: "warning",
  paid: "success",
  fulfilled: "success",
  shipped: "accent",
  refunded: "neutral",
  cancelled: "danger"
};

const PAYMENT_LABEL: Record<OrderPaymentStatus, string> = {
  awaiting: text.status.awaitingPayment,
  authorized: text.status.authorized,
  paid: common.status.paid,
  partially_refunded: common.status.partiallyRefunded,
  refunded: common.status.refunded,
  failed: text.status.failed
};

const PAYMENT_TONE: Record<OrderPaymentStatus, BadgeTone> = {
  awaiting: "warning",
  authorized: "accent",
  paid: "success",
  partially_refunded: "neutral",
  refunded: "neutral",
  failed: "danger"
};

export function OrderStatusBadge({ status, simulated }: { status: OrderStatus; simulated?: boolean }) {
  return <Badge.Root tone={STATUS_TONE[status]}>{simulated ? fill(text.status.demo, { status: STATUS_LABEL[status] }) : STATUS_LABEL[status]}</Badge.Root>;
}

type PaymentBadgeProps = { paymentStatus: OrderPaymentStatus; paymentMethod: PaymentMethod; simulated?: boolean };

export function PaymentStatusBadge({ paymentStatus, paymentMethod, simulated }: PaymentBadgeProps) {
  const label = paymentStatus === "awaiting" && paymentMethod === "eft" ? text.status.awaitingEft : PAYMENT_LABEL[paymentStatus];
  return <Badge.Root tone={PAYMENT_TONE[paymentStatus]}>{simulated ? fill(text.status.demo, { status: label }) : label}</Badge.Root>;
}
