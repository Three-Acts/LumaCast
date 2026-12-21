import type { OrderPaymentStatus, OrderStatus, PaymentMethod } from "@three-acts/sdk/commerce";
import { Badge, type BadgeTone } from "../ui/badge";

const STATUS_LABEL: Record<OrderStatus, string> = {
  pending: "Pending",
  paid: "Paid",
  fulfilled: "Fulfilled",
  shipped: "Shipped",
  refunded: "Refunded",
  cancelled: "Cancelled"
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
  awaiting: "Awaiting payment",
  authorized: "Authorized",
  paid: "Paid",
  partially_refunded: "Partially refunded",
  refunded: "Refunded",
  failed: "Failed"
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
  return <Badge.Root tone={STATUS_TONE[status]}>{STATUS_LABEL[status]}{simulated && " · Demo"}</Badge.Root>;
}

type PaymentBadgeProps = { paymentStatus: OrderPaymentStatus; paymentMethod: PaymentMethod; simulated?: boolean };

export function PaymentStatusBadge({ paymentStatus, paymentMethod, simulated }: PaymentBadgeProps) {
  const label = paymentStatus === "awaiting" && paymentMethod === "eft" ? "Awaiting EFT" : PAYMENT_LABEL[paymentStatus];
  return <Badge.Root tone={PAYMENT_TONE[paymentStatus]}>{simulated ? `${label} · Demo` : label}</Badge.Root>;
}
