import type { HTMLAttributes, ReactNode } from "react";
import type { PriceBreakdown, QuoteResponse } from "@three-acts/sdk/commerce";
import { cn } from "../../lib/class-names";
import { formatMoney } from "../../lib/format";

type RowProps = { label: ReactNode; value: ReactNode; muted?: boolean; strong?: boolean };

function Row({ label, value, muted, strong }: RowProps) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-md text-body text-ink",
        muted && "text-small",
        strong && "text-h3 font-medium tracking-ui"
      )}
    >
      <span className="wrap-anywhere">{label}</span>
      <span className="shrink-0">{value}</span>
    </div>
  );
}

type OrderSummaryProps = HTMLAttributes<HTMLDivElement> & {
  className?: string;
  /** A `PriceBreakdown` — or anything that extends one, e.g. an `Order`. */
  breakdown: PriceBreakdown;
  /** The exact lines being confirmed, when the cart isn't already on screen. */
  pricedLines?: QuoteResponse["pricedLines"];
  /** The code to label the discount row with, when `breakdown.discountTotal > 0`. */
  discountCode?: string;
  /** e.g. "Estimated · confirmed at checkout" on the cart page. Omit on checkout/confirmation, where the breakdown is final. */
  note?: ReactNode;
  /** Rendered below the totals — the discount-code form, a submit button. */
  footer?: ReactNode;
};

type OrderAmountsProps = Pick<OrderSummaryProps, "breakdown" | "discountCode"> & { totalLabel?: string };

/** Use the recorded breakdown for quotes and purchases, including order history. */
export function OrderAmounts({ breakdown, discountCode, totalLabel = "Total" }: OrderAmountsProps) {
  const { currency } = breakdown;
  return (
    <>
      <div className="flex flex-col gap-xs border-t border-line pt-md">
        <Row label="Subtotal" value={formatMoney(breakdown.subtotal, currency)} />
        {breakdown.discountTotal > 0 && (
          <Row label={discountCode ? `Discount (${discountCode})` : "Discount"} value={`−${formatMoney(breakdown.discountTotal, currency)}`} muted />
        )}
        {breakdown.shippingTotal > 0 && <Row label="Shipping" value={formatMoney(breakdown.shippingTotal, currency)} muted />}
        {breakdown.taxTotal > 0 && <Row label="Tax" value={formatMoney(breakdown.taxTotal, currency)} muted />}
      </div>

      <div className="border-t border-line-strong pt-md">
        <Row label={totalLabel} value={formatMoney(breakdown.total, currency)} strong />
      </div>
    </>
  );
}

export function OrderSummary({ breakdown, pricedLines, discountCode, note, footer, className, ...props }: OrderSummaryProps) {
  const items = pricedLines && (
    <ul className="flex flex-col gap-xs text-small text-ink">
      {pricedLines.map((line) => (
        <li key={line.slug} className="flex flex-wrap items-baseline justify-between gap-x-sm">
          <span className="font-medium wrap-anywhere">{line.title}</span>
          <span>{line.quantity} × {formatMoney(line.unitPrice, breakdown.currency)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className={cn("flex flex-col gap-md border border-line-strong rounded-card bg-surface p-xl", className)} {...props}>
      <div className="flex items-baseline justify-between gap-md">
        <h2 className="text-h3 font-medium tracking-ui text-ink">Order summary</h2>
        <span className="text-small text-ink">
          {breakdown.itemCount} {breakdown.itemCount === 1 ? "item" : "items"}
        </span>
      </div>

      {pricedLines && pricedLines.length > 4 ? (
        <details>
          <summary className="focus-ring mb-xs cursor-pointer text-small font-medium text-ink">Review items</summary>
          {items}
        </details>
      ) : items}
      {note && <p className="text-small text-ink">{note}</p>}
      <OrderAmounts breakdown={breakdown} discountCode={discountCode} />
      {footer && <div className="flex flex-col gap-md border-t border-line pt-md">{footer}</div>}
    </div>
  );
}

export default OrderSummary;
