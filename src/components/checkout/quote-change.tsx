import { useEffect, useId, useRef } from "react";
import { formatMoney } from "../../lib/format";
import type { PriceReview } from "./use-cart-quote";

export function QuoteChange({ review, deliveryChanged }: { review?: PriceReview; deliveryChanged?: boolean }) {
  const notice = useRef<HTMLElement>(null);
  const heading = useId();
  const summary = useId();
  useEffect(() => {
    // A background tab changing the cart must not interrupt typing.
    if (review && !review.cartChanged && !deliveryChanged) notice.current?.focus();
  }, [review, deliveryChanged]);
  if (!review) return null;

  const { previous, quote, discountRemoved } = review;
  const was = (price: number) => formatMoney(price, previous.currency);
  const now = (price: number) => formatMoney(price, quote.currency);
  const sameCurrency = previous.currency === quote.currency;
  const sameTotal = sameCurrency && previous.breakdown.total === quote.breakdown.total;
  const bySlug = new Map(previous.pricedLines.map((line) => [line.slug, line]));
  const changes = quote.pricedLines.flatMap((line) => {
    const old = bySlug.get(line.slug);
    if (!old) return [{ key: line.slug, title: line.title, detail: `Added · ${line.quantity} × ${now(line.unitPrice)}` }];
    bySlug.delete(line.slug);
    if (old.quantity !== line.quantity) {
      return [{ key: line.slug, title: line.title, detail:
        `${old.quantity} × ${was(old.unitPrice)} to ${line.quantity} × ${now(line.unitPrice)}` }];
    }
    if (sameCurrency && old.unitPrice === line.unitPrice && old.sku === line.sku) return [];
    const title = old.sku === line.sku ? line.title : `${line.title} (${old.sku} to ${line.sku})`;
    return [{ key: line.slug, title, detail: `${was(old.unitPrice)} to ${now(line.unitPrice)} each` }];
  });
  for (const removed of bySlug.values()) {
    changes.push({ key: removed.slug, title: removed.title, detail: `Removed · ${removed.quantity} × ${was(removed.unitPrice)}` });
  }
  const adjustments = [
    ["discountTotal", "Discount"], ["shippingTotal", "Shipping"], ["taxTotal", "Tax"]
  ] as const;
  for (const [field, title] of adjustments) {
    const old = previous.breakdown[field];
    const current = quote.breakdown[field];
    if (old !== current) changes.push({ key: `amount:${field}`, title, detail: `${was(old)} to ${now(current)}` });
  }

  return (
    <section ref={notice} tabIndex={-1} aria-live={review.cartChanged ? "polite" : undefined} aria-labelledby={heading} aria-describedby={summary}
      className="focus-ring flex flex-col gap-xs rounded-card border border-line-strong border-l-heavy p-md text-body text-ink">
      <h3 id={heading} className="font-medium">
        {review.cartChanged ? "Your cart changed. Review the items." : discountRemoved ? "Your discount ended. Review the new total." :
          !sameTotal ? "Review your new total." : deliveryChanged ? "Review your updated order." : "Review the updated prices."}
      </h3>
      <div id={summary} className="flex flex-col gap-xs">
        {sameTotal ? <p>Your total is still {now(quote.breakdown.total)}.</p> : (
          <dl>
            <div className="flex flex-wrap justify-between gap-x-xs"><dt>Previous total</dt><dd>{was(previous.breakdown.total)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-xs font-medium"><dt>New total</dt><dd>{now(quote.breakdown.total)}</dd></div>
          </dl>
        )}
        {changes.length > 0 && (
          <ul className="flex flex-col gap-xs border-t border-line pt-xs text-small">
            {changes.map(({ key, title, detail }) => (
              <li key={key}>
                <span className="block font-medium wrap-anywhere">{title}</span>
                {detail}
              </li>
            ))}
          </ul>
        )}
        {review.cartChanged && <a href="/cart" className="focus-ring w-fit font-medium underline underline-offset-sm">Review cart</a>}
      </div>
    </section>
  );
}
