import type { Order } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { Badge } from "../ui/badge";

export function OrderRefund({ order }: { order: Order }) {
  const { paymentStatus, refundedTotal, total, currency } = order;
  const demo = order.simulated === true && " · Demo";
  if (paymentStatus === "refunded") return <Badge.Root tone="neutral">Refunded{demo}</Badge.Root>;
  if (paymentStatus !== "partially_refunded") return null;

  return (
    <span className="flex flex-col items-start gap-2xs">
      <Badge.Root tone="warning">Partially refunded{demo}</Badge.Root>
      {refundedTotal !== undefined && (
        <span className="text-small text-ink">
          {formatMoney(refundedTotal, currency)} returned · {formatMoney(total - refundedTotal, currency)} net paid
        </span>
      )}
    </span>
  );
}
