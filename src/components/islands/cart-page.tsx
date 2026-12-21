import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type SubmitEvent } from "react";
import { availabilityLabel, isPurchasable, MAX_CART_LINES, type CartLine, type CartMutation, type Product } from "@three-acts/sdk/commerce";
import { useCart, useCartStore } from "@three-acts/sdk/commerce/react";
import { OrderSummary } from "../checkout/order-summary";
import { PaymentUnavailable, PreviousCartPayment } from "../checkout/previous-payment";
import { getCatalogue, getStaticCatalogue, refreshProducts, subscribeCatalogue } from "../checkout/product-catalogue";
import { unitLimit } from "../checkout/cart-limits";
import { CartSaveNotice } from "../checkout/cart-save-notice";
import { QuantityStepper } from "../checkout/quantity-stepper";
import { estimateLabel, SHIPPING_COUNTRIES } from "../checkout/countries";
import { SHIPPING_METHOD, useCartQuote } from "../checkout/use-cart-quote";
import { useCartDestination } from "../checkout/use-shop-destination";
import { useValidatedDiscount } from "../checkout/use-validated-discount";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Field } from "../ui/field";
import { Image } from "../ui/image";
import { Notice } from "../ui/notice";
import { AppProviders } from "../../lib/providers";
import { formatMoney } from "../../lib/format";

type ResolvedLine = { line: CartLine; product: Product | undefined; purchasable: boolean };

type CartLineRowProps = ResolvedLine & {
  disabled: boolean;
  onQuantityChange: (quantity: number) => void;
  onRemove: () => void;
};

/**
 * One cart line. A stand-alone component (rather than inlined in the list
 * `.map`) so an early return can narrow `product` from `Product | undefined`
 * to `Product` for the rest of the render — a flagged line (product deleted,
 * unpublished, or no longer purchasable) only ever shows what's still known
 * (the slug, or the product's own availability label) plus Remove.
 */
function CartLineRow({ line, product, purchasable, disabled, onQuantityChange, onRemove }: CartLineRowProps) {
  if (!product || !purchasable) {
    return (
      <li className="flex flex-col gap-md p-lg min-landscape:flex-row min-landscape:items-center">
        <div className="flex flex-1 items-center gap-md">
          <span className="flex size-6xl shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block" aria-hidden="true">
            <span className="text-small text-ink">No image</span>
          </span>
          <div className="flex flex-col gap-xs">
            <span className="text-body font-medium text-ink">{product?.title ?? line.sku ?? line.slug}</span>
            <Badge.Root tone="danger">{product ? availabilityLabel(product) : "No longer available"}</Badge.Root>
          </div>
        </div>
        <div className="flex items-center justify-between gap-xl min-landscape:justify-end">
          <span className="text-small text-ink">Qty {line.quantity}</span>
          <Button.Root type="button" variant="ghost" size="sm" onClick={onRemove} disabled={disabled} aria-label={`Remove ${product?.title ?? line.sku ?? line.slug}`}>
            Remove
          </Button.Root>
        </div>
      </li>
    );
  }

  const image = product.images[0];
  const limit = unitLimit(product);

  return (
    <li className="flex flex-col gap-md p-lg min-landscape:flex-row min-landscape:items-center">
      <div className="flex flex-1 items-center gap-md">
        <span className="flex size-6xl shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block">
          {image ? (
            <Image src={image.src} alt={image.alt} width={160} height={160} className="size-full object-cover" />
          ) : (
            <span aria-hidden="true" className="text-small text-ink">
              No image
            </span>
          )}
        </span>
        <div className="flex flex-col gap-xs">
          <a href={`/shop/${product.slug}`} className="focus-ring text-body font-medium text-ink hover:underline">
            {product.title}
          </a>
          <span className="text-small text-ink">{formatMoney(product.price, product.currency)} each</span>
          {line.quantity > limit && (
            <p role="status" className="text-small text-ink">
              Only {limit} available.{" "}
              <button type="button" className="focus-ring font-medium underline underline-offset-sm"
                disabled={disabled} onClick={() => onQuantityChange(limit)}>
                Reduce to {limit}
              </button>
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-sm min-landscape:justify-end">
        <QuantityStepper
          quantity={line.quantity}
          onChange={onQuantityChange}
          max={limit}
          disabled={disabled}
          label={`Quantity for ${product.title}`}
        />
        <span className="shrink-0 text-right text-body font-medium text-ink min-landscape:min-w-6xl">{formatMoney(product.price * line.quantity, product.currency)}</span>
        <Button.Root type="button" variant="ghost" size="sm" onClick={onRemove} disabled={disabled} aria-label={`Remove ${product.title}`} className="px-2xs min-landscape:px-md">
          Remove
        </Button.Root>
      </div>
    </li>
  );
}

const noCatalogue = () => () => {};

function CartPageInner() {
  const store = useCartStore();
  const { cart, lines, persistence, saveTarget } = useCart();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const [discountInput, setDiscountInput] = useState("");

  const hasItems = lines.length > 0;
  const destination = useCartDestination(hasItems);
  const { country } = destination;
  const editsBlocked = saving || persistence === "conflict" || (saveTarget === "member" && persistence !== "saved");
  const {
    activeCode: discountCode, pendingReason, checking: discountChecking, checkingSaved,
    staleReason, dismiss, applyError, cancelApply, apply, remove: removeDiscount
  } = useValidatedDiscount(cart, country, SHIPPING_METHOD);
  const quote = useCartQuote({ lines, discountCode, country: checkingSaved ? "" : country, shippingMethod: SHIPPING_METHOD });

  const { products: catalogue, status } = useSyncExternalStore(hasItems ? subscribeCatalogue : noCatalogue, getCatalogue, getStaticCatalogue);
  const retryQuote = quote.retry;
  useEffect(() => {
    if (!hasItems) return;
    function refreshQuote() {
      if (document.visibilityState === "visible") retryQuote();
    }
    document.addEventListener("visibilitychange", refreshQuote);
    return () => document.removeEventListener("visibilitychange", refreshQuote);
  }, [hasItems, retryQuote]);

  useEffect(() => {
    if (quote.status === "error") refreshProducts();
  }, [quote.status]);

  function retry() {
    refreshProducts();
    retryQuote();
  }

  const resolvedLines: ResolvedLine[] = useMemo(() => {
    if (!catalogue) return [];
    return lines.map((line) => {
      const current = catalogue.get(line.slug);
      const product = (line.sku && current?.sku !== line.sku) || (line.productId && current?.id !== line.productId)
        ? undefined : current;
      return { line, product, purchasable: product ? isPurchasable(product) : false };
    });
  }, [lines, catalogue]);

  async function edit(mutation: CartMutation) {
    if (pending.current) return;
    if (!cart.discountCode) cancelApply();
    pending.current = true;
    setSaving(true);
    try {
      await store.mutate(mutation);
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }

  async function handleApplyDiscount(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || editsBlocked) return;
    const ok = await apply(discountInput);
    if (ok) setDiscountInput(current => current === discountInput ? "" : current);
  }

  if (cart.lines.length === 0) {
    if (persistence !== "saved" && saveTarget === "browser") return <CartSaveNotice />;
    return (
      <EmptyState.Root
        title="Your cart is empty"
        description="Browse the shop and add something worth building on."
        action={
          <Button.Link href="/shop" size="lg">
            Continue shopping
          </Button.Link>
        }
      />
    );
  }

  const needsAdjustment = lines.length > MAX_CART_LINES ||
    resolvedLines.some(({ product, line }) => !product || line.quantity > unitLimit(product));
  const ready = !saving && !discountChecking && persistence === "saved" && status === "ready" && !needsAdjustment;
  const applied = !pendingReason && !needsAdjustment && quote.status === "ready";
  const summaryFooter = (
    <>
      {staleReason && (
        <Notice.Root tone="error" className="text-small">
          Discount removed. {staleReason}{" "}
          <button type="button" onClick={dismiss} className="focus-ring font-medium underline underline-offset-sm">
            Dismiss
          </button>
        </Notice.Root>
      )}

      {pendingReason && <Notice.Root tone="info">{pendingReason} We’ll check again at checkout.</Notice.Root>}
      {cart.discountCode ? (
        <div className="flex flex-wrap items-center justify-between gap-sm text-body text-ink">
          <span className="min-w-0 wrap-anywhere font-medium" role="status">
            Code {cart.discountCode}{applied ? " applied" : persistence === "saved" && " saved"}
          </span>
          <button type="button" onClick={removeDiscount} disabled={editsBlocked || (discountChecking && !checkingSaved)}
            className="focus-ring text-small font-medium underline underline-offset-sm disabled:opacity-disabled">
            Remove discount
          </button>
          {applyError && <Notice.Root tone="error" className="text-small">{applyError}</Notice.Root>}
        </div>
      ) : (
        <form onSubmit={handleApplyDiscount} className="flex flex-col gap-xs">
          <Field.Root label="Discount code" id="discount-code" error={applyError}>
            <div className="flex gap-xs">
              <Field.Input
                className="min-w-0"
                value={discountInput}
                onChange={(event) => {
                  cancelApply();
                  setDiscountInput(event.target.value);
                }}
                autoComplete="off"
              />
              <Button.Root type="submit" variant="secondary" size="md" loading={discountChecking} disabled={!country || editsBlocked}>
                Apply
              </Button.Root>
            </div>
          </Field.Root>
        </form>
      )}

      {quote.status === "ready" && ready ? (
        <Button.Link href={destination.checkoutPath} size="lg" className="w-full justify-center"
          onClick={(event) => {
            if (pending.current || store.getPersistence() !== "saved" || store.getState() !== cart) event.preventDefault();
          }}>
          Proceed to checkout
        </Button.Link>
      ) : (
        <Button.Root type="button" size="lg" className="w-full justify-center" disabled>
          Proceed to checkout
        </Button.Root>
      )}
    </>
  );

  return (
    <div className="flex flex-col gap-3xl tablet:grid tablet:grid-cols-summary tablet:items-start">
      <div className="flex min-w-0 flex-col gap-xl">
        <CartSaveNotice />
        {lines.length > MAX_CART_LINES && (
          <Notice.Root tone="error">Remove items until your cart has {MAX_CART_LINES} different items or fewer.</Notice.Root>
        )}
        {status === "error" && (
          <Notice.Root tone="error" title="Couldn't load the shop">
            We couldn’t check current availability.{" "}
            <button type="button" onClick={retry} className="focus-ring font-medium underline underline-offset-sm">
              Try again
            </button>
          </Notice.Root>
        )}
        {!catalogue && status === "checking" && <Notice.Root tone="info">Loading your cart…</Notice.Root>}

        {catalogue && (
          <ul className="flex flex-col divide-y divide-line-strong border border-line-strong rounded-card bg-surface">
            {resolvedLines.map((entry) => (
              <CartLineRow
                key={entry.line.slug}
                {...entry}
                disabled={editsBlocked}
                onQuantityChange={(quantity) => void edit({ type: "setQuantity", slug: entry.line.slug, quantity })}
                onRemove={() => void edit({ type: "remove", slug: entry.line.slug })}
              />
            ))}
          </ul>
        )}
      </div>

      <section aria-label="Order summary" className="min-w-0 rounded-card border border-line-strong bg-surface">
        <div className="px-xl pt-xl">
          <Field.Root label={destination.delivery ? "Delivery country" : "Billing country"} hint={destination.hint}>
            <Field.Select value={country} disabled={Boolean(destination.error)} onChange={(event) => destination.chooseCountry(event.target.value)}>
              <option value="">Select a country</option>
              {SHIPPING_COUNTRIES.map(({ code, name }) => (
                <option key={code} value={code}>{name}</option>
              ))}
            </Field.Select>
          </Field.Root>
        </div>
        {needsAdjustment && status === "ready" ? (
          <div className="flex flex-col gap-sm px-xl pb-md pt-xl">
            <h2 className="text-h3 font-medium tracking-ui text-ink">Order summary</h2>
            <p role="status" className="text-body text-ink">Adjust the items in your cart to see the updated total.</p>
          </div>
        ) : quote.status === "ready" ? (
          <OrderSummary
            className="border-none pb-md"
            breakdown={quote.quote.breakdown}
            discountCode={discountCode}
            note={estimateLabel(country)}
          />
        ) : (
          <div className="flex flex-col gap-md px-xl pb-md pt-xl">
            <h2 className="text-h3 font-medium tracking-ui text-ink">Order summary</h2>
            {destination.error ? (
              <Notice.Root tone="error">
                {destination.error}{" "}
                <button type="button" onClick={destination.retry} className="focus-ring font-medium underline underline-offset-sm">
                  Retry
                </button>
              </Notice.Root>
            ) : !country && !destination.loading ? (
              <p role="status" className="text-body text-ink">{estimateLabel(country)}</p>
            ) : quote.status === "error" && quote.unavailable ? (
              <PaymentUnavailable />
            ) : quote.status === "error" ? (
              <Notice.Root tone="error" title="Couldn't calculate your cart total">
                {quote.message}{" "}
                <button type="button" onClick={retry} className="focus-ring font-medium underline underline-offset-sm">
                  Retry total
                </button>
              </Notice.Root>
            ) : (
              <p role="status" className="text-body text-ink">Calculating your cart total…</p>
            )}
          </div>
        )}
        <div className="mx-xl flex flex-col gap-md border-t border-line pb-xl pt-md">{summaryFooter}</div>
      </section>
    </div>
  );
}

/**
 * `/cart` — reads the shared cart store, resolves lines against the live
 * catalogue for the line items and requests the API quote for the selected
 * shipping estimate. Wrapped in
 * `AppProviders` (see `src/lib/providers.tsx`) so it shares `cartStore` with
 * the header's `CartButton` and every other island.
 */
export function CartPage() {
  return (
    <AppProviders auth shopping>
      <div className="flex flex-col gap-xl">
        <PreviousCartPayment />
        <CartPageInner />
      </div>
    </AppProviders>
  );
}

export default CartPage;
