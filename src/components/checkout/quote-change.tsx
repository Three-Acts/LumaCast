import { useEffect, useId, useRef } from "react";
import { formatMoney, formatPrice } from "../../lib/format";
import type { PriceReview } from "./use-cart-quote";
import { localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import text from "../../text/cart.json";
import common from "../../text/common.json";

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
  const wasPrice = (price: number) => formatPrice(price, previous.currency);
  const nowPrice = (price: number) => formatPrice(price, quote.currency);
  const sameCurrency = previous.currency === quote.currency;
  const sameTotal = sameCurrency && previous.breakdown.total === quote.breakdown.total;
  const bySlug = new Map(previous.pricedLines.map((line) => [line.slug, line]));
  const changes = quote.pricedLines.flatMap((line) => {
    const old = bySlug.get(line.slug);
    if (!old) return [{ key: line.slug, title: line.title, detail: fill(text.review.added, { quantity: line.quantity, price: nowPrice(line.unitPrice) }) }];
    bySlug.delete(line.slug);
    if (old.quantity !== line.quantity) {
      return [{ key: line.slug, title: line.title, detail: fill(text.review.newQuantity, {
        oldQuantity: old.quantity, oldPrice: wasPrice(old.unitPrice), quantity: line.quantity, price: nowPrice(line.unitPrice)
      }) }];
    }
    if (sameCurrency && old.unitPrice === line.unitPrice && old.sku === line.sku) return [];
    const title = old.sku === line.sku ? line.title : fill(text.review.newVersion, { product: line.title, oldSku: old.sku, sku: line.sku });
    return [{ key: line.slug, title, detail: fill(text.review.newPrice, { oldPrice: was(old.unitPrice), price: now(line.unitPrice) }) }];
  });
  for (const removed of bySlug.values()) {
    changes.push({ key: removed.slug, title: removed.title, detail: fill(text.review.removed, { quantity: removed.quantity, price: wasPrice(removed.unitPrice) }) });
  }
  const adjustments = [
    ["discountTotal", common.totals.discount], ["shippingTotal", common.totals.shipping], ["taxTotal", common.totals.tax]
  ] as const;
  for (const [field, title] of adjustments) {
    const old = previous.breakdown[field];
    const current = quote.breakdown[field];
    if (old !== current) changes.push({ key: `amount:${field}`, title, detail: fill(text.review.newAmount, { oldAmount: was(old), amount: now(current) }) });
  }

  return (
    <section ref={notice} tabIndex={-1} aria-live={review.cartChanged ? "polite" : undefined} aria-labelledby={heading} aria-describedby={summary}
      className="focus-ring flex flex-col gap-xs rounded-card border border-line-strong border-s-heavy p-md text-body text-ink">
      <h3 id={heading} className="font-medium">
        {review.cartChanged ? text.review.cartChanged : discountRemoved ? text.review.discountEnded :
          !sameTotal ? text.review.totalChanged : deliveryChanged ? text.review.orderChanged : text.review.pricesChanged}
      </h3>
      <div id={summary} className="flex flex-col gap-xs">
        {sameTotal ? <p>{fill(text.review.sameTotal, { total: now(quote.breakdown.total) })}</p> : (
          <dl>
            <div className="flex flex-wrap justify-between gap-x-xs"><dt>{text.review.previousTotal}</dt><dd>{was(previous.breakdown.total)}</dd></div>
            <div className="flex flex-wrap justify-between gap-x-xs font-medium"><dt>{text.review.newTotal}</dt><dd>{now(quote.breakdown.total)}</dd></div>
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
        {review.cartChanged && <a href={localPath("/cart")} className="link-text font-medium">{common.actions.reviewCart}</a>}
      </div>
    </section>
  );
}
