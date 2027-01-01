import type { Order } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { fill } from "../../lib/text";
import accountText from "../../text/account.json";
import common from "../../text/common.json";
import { Badge } from "../ui/badge";

const text = accountText.orders;

export function OrderRefund({ order }: { order: Order }) {
  const { paymentStatus, refundedTotal, total, currency } = order;
  const label = (status: string) => order.simulated === true ? fill(text.demo, { status }) : status;
  if (paymentStatus === "refunded") return <Badge.Root tone="neutral">{label(common.status.refunded)}</Badge.Root>;
  if (paymentStatus !== "partially_refunded") return null;

  return (
    <span className="flex flex-col items-start gap-2xs">
      <Badge.Root tone="warning">{label(common.status.partiallyRefunded)}</Badge.Root>
      {refundedTotal !== undefined && (
        <span className="text-small text-ink">
          {fill(text.refundedAmounts, { returned: formatMoney(refundedTotal, currency), paid: formatMoney(total - refundedTotal, currency) })}
        </span>
      )}
    </span>
  );
}
