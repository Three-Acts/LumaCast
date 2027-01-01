import type { HTMLAttributes, ReactNode } from "react";
import type { PriceBreakdown, QuoteResponse } from "@three-acts/sdk/commerce";
import { cn } from "../../lib/class-names";
import { formatCount, formatMoney, formatPrice } from "../../lib/format";
import { fill } from "../../lib/text";
import text from "../../text/cart.json";
import common from "../../text/common.json";

/** A figure that is being worked out again keeps its place, but is not shown. */
export function Figure({ value, pending }: { value: ReactNode; pending?: boolean }) {
  if (!pending) return value;
  return (
    <span className="relative inline-block">
      <span className="invisible">{value}</span>
      <span aria-hidden="true" className="absolute inset-x-0 inset-y-2xs animate-pulse bg-block motion-reduce:animate-none" />
      <span className="sr-only">{text.summary.updating}</span>
    </span>
  );
}

type RowProps = { label: ReactNode; value: ReactNode; muted?: boolean; strong?: boolean; pending?: boolean };

function Row({ label, value, muted, strong, pending }: RowProps) {
  return (
    <div
      className={cn(
        "flex items-baseline justify-between gap-md text-body text-ink",
        muted && "text-small",
        strong && "text-h3 font-medium tracking-ui"
      )}
    >
      <span className="wrap-anywhere">{label}</span>
      <span className="shrink-0"><Figure value={value} pending={pending} /></span>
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
  /** The breakdown is of the cart as it was: keep its rows, hide its figures. */
  pending?: boolean;
};

type OrderAmountsProps = Pick<OrderSummaryProps, "breakdown" | "discountCode" | "pending"> & { totalLabel?: string };

/** Use the recorded breakdown for quotes and purchases, including order history. */
export function OrderAmounts({ breakdown, discountCode, pending, totalLabel = common.totals.total }: OrderAmountsProps) {
  const { currency } = breakdown;
  return (
    <>
      <div className="flex flex-col gap-xs border-t border-line pt-md">
        <Row pending={pending} label={common.totals.subtotal} value={formatMoney(breakdown.subtotal, currency)} />
        {breakdown.discountTotal > 0 && (
          <Row pending={pending} label={discountCode ? fill(text.summary.discountCode, { code: discountCode }) : common.totals.discount} value={`−${formatMoney(breakdown.discountTotal, currency)}`} muted />
        )}
        {breakdown.shippingTotal > 0 && <Row pending={pending} label={common.totals.shipping} value={formatMoney(breakdown.shippingTotal, currency)} muted />}
        {breakdown.taxTotal > 0 && <Row pending={pending} label={common.totals.tax} value={formatMoney(breakdown.taxTotal, currency)} muted />}
      </div>

      <div className="border-t border-line-strong pt-md">
        <Row pending={pending} label={totalLabel} value={formatMoney(breakdown.total, currency)} strong />
      </div>
    </>
  );
}

export function OrderSummary({ breakdown, pricedLines, discountCode, note, footer, pending, className, ...props }: OrderSummaryProps) {
  const items = pricedLines && (
    <ul className="flex flex-col gap-xs text-small text-ink">
      {pricedLines.map((line) => (
        <li key={line.slug} className="flex items-baseline justify-between gap-sm">
          <span className="min-w-0 font-medium wrap-anywhere">{line.title}</span>
          <span className="shrink-0">{line.quantity} × {formatPrice(line.unitPrice, breakdown.currency)}</span>
        </li>
      ))}
    </ul>
  );
  return (
    <div className={cn("flex flex-col gap-md border border-line-strong rounded-card bg-surface p-xl", className)} {...props}>
      <div className="flex items-baseline justify-between gap-md">
        <h2 className="text-h3 font-medium tracking-ui text-ink">{common.orderSummary}</h2>
        <span className="shrink-0 text-small text-ink">
          <Figure value={formatCount(text.summary.items, breakdown.itemCount)} pending={pending} />
        </span>
      </div>

      {pricedLines && pricedLines.length > 4 ? (
        <details>
          <summary className="focus-ring mb-xs cursor-pointer text-small font-medium text-ink">{text.summary.reviewItems}</summary>
          {items}
        </details>
      ) : items}
      {note && <p className="text-small text-ink">{note}</p>}
      <OrderAmounts breakdown={breakdown} discountCode={discountCode} pending={pending} />
      {footer && <div className="flex flex-col gap-md border-t border-line pt-md">{footer}</div>}
    </div>
  );
}

export default OrderSummary;
