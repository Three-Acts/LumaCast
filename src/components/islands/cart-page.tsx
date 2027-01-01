import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type SubmitEvent } from "react";
import { isPurchasable, MAX_CART_LINES, type CartLine, type Product, type QuoteResponse } from "@three-acts/sdk/commerce";
import { useCart, useCartStore } from "@three-acts/sdk/commerce/react";
import { Figure, OrderSummary } from "../checkout/order-summary";
import { PaymentUnavailable, PreviousCartPayment } from "../checkout/previous-payment";
import { getCatalogue, getStaticCatalogue, refreshProducts, subscribeCatalogue } from "../checkout/product-catalogue";
import { fullCartMessage, unitLimit } from "../checkout/cart-limits";
import { BeforeCart } from "../checkout/before-cart";
import { useShowFooter } from "../../lib/use-show-footer";
import { CartSaveNotice } from "../checkout/cart-save-notice";
import { QuantityStepper } from "../checkout/quantity-stepper";
import { estimateLabel, SHIPPING_COUNTRIES } from "../checkout/countries";
import { SHIPPING_METHOD, useCartQuote } from "../checkout/use-cart-quote";
import { useCartDestination } from "../checkout/use-shop-destination";
import { useValidatedDiscount } from "../checkout/use-validated-discount";
import { availabilityLabel } from "../shop/availability";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Field } from "../ui/field";
import { Image } from "../ui/image";
import { Notice } from "../ui/notice";
import { AppProviders } from "../../lib/providers";
import { isRoutableSlug, pagePath } from "../../content/routable";
import { formatCount, formatMoney, formatPrice } from "../../lib/format";
import { useReady } from "../../lib/use-ready";
import { localPath } from "../../lib/locale";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import text from "../../text/cart.json";
import common from "../../text/common.json";

type ResolvedLine = { line: CartLine; product: Product | undefined; purchasable: boolean };

type CartLineRowProps = ResolvedLine & {
  disabled: boolean;
  /** The quantity controls also take presses while an earlier one saves. */
  stepperDisabled: boolean;
  /** A quantity asked for that the cart doesn't hold yet. */
  wanted?: number;
  /** This line's amounts are about to change. */
  updating: boolean;
  onQuantityChange: (quantity: number) => void;
  onLimit: () => void;
  onRemove: () => void;
};

/**
 * A line's picture and name. Beside the controls it is never narrower than its
 * longest word, up to the width set here, so the controls wrap before words
 * break. A longer word than that still breaks and can't widen the page.
 */
const LINE_NAMES = "flex flex-1 items-center gap-md min-landscape:w-band";

/**
 * One cart line. A stand-alone component (rather than inlined in the list
 * `.map`) so an early return can narrow `product` from `Product | undefined`
 * to `Product` for the rest of the render — a flagged line (product deleted,
 * unpublished, or no longer purchasable) only ever shows what's still known
 * (the slug, or the product's own availability label) plus Remove.
 */
function CartLineRow({ line, product, purchasable, disabled, stepperDisabled, wanted, updating, onQuantityChange, onLimit, onRemove }: CartLineRowProps) {
  if (!product || !purchasable) {
    return (
      <li className="flex flex-col gap-md p-lg min-landscape:flex-row min-landscape:items-center">
        <div className={LINE_NAMES}>
          <span className="flex size-6xl shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block" aria-hidden="true">
            <span className="text-small text-ink">{common.noImage}</span>
          </span>
          <div className="flex min-w-0 flex-col gap-xs wrap-break-word">
            <span className="text-body font-medium text-ink">{product?.title ?? line.sku ?? line.slug}</span>
            <Badge.Root tone="danger">{product ? availabilityLabel(product) : text.line.gone}</Badge.Root>
          </div>
        </div>
        <div className="flex items-center justify-between gap-xl min-landscape:justify-end">
          <span className="text-small text-ink">{fill(text.line.quantity, { quantity: line.quantity })}</span>
          <Button.Root type="button" variant="ghost" size="sm" onClick={onRemove} disabled={disabled} focusableWhenDisabled data-remove={line.slug}
            aria-label={fill(text.line.removeProduct, { product: product?.title ?? line.sku ?? line.slug })}>
            {text.line.remove}
          </Button.Root>
        </div>
      </li>
    );
  }

  const image = product.images[0];
  const limit = unitLimit(product);

  return (
    <li className="flex flex-col gap-md p-lg min-landscape:flex-row min-landscape:items-center">
      <div className={LINE_NAMES}>
        <span className="flex size-6xl shrink-0 items-center justify-center overflow-hidden rounded-media border border-line bg-block">
          {image ? (
            <Image src={image.src} alt={image.alt} width={160} height={160} className="size-full object-cover" />
          ) : (
            <span aria-hidden="true" className="text-small text-ink">
              {common.noImage}
            </span>
          )}
        </span>
        <div className="flex min-w-0 flex-col gap-xs wrap-break-word">
          {isRoutableSlug(product.slug) ? (
            <a href={localPath(pagePath("/shop", product.slug))} className="link-plain text-body font-medium text-ink">
              {product.title}
            </a>
          ) : <span className="text-body font-medium text-ink">{product.title}</span>}
          <span className="text-small text-ink">{product.price === 0 ? common.free : fill(text.line.price, { price: formatMoney(product.price, product.currency) })}</span>
          {line.quantity > limit && (
            <p role="status" className="text-small text-ink">
              {fill(text.line.excess, { limit })}{" "}
              <button type="button" className="link-text font-medium"
                disabled={disabled} onClick={(event) => {
                  // This button goes away with the excess; leave focus on the quantity.
                  event.currentTarget.closest("li")?.querySelector("input")?.focus();
                  onQuantityChange(limit);
                }}>
                {fill(text.line.reduce, { limit })}
              </button>
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-sm min-landscape:justify-end">
        <QuantityStepper
          quantity={wanted ?? line.quantity}
          onChange={onQuantityChange}
          max={limit}
          onLimit={onLimit}
          disabled={stepperDisabled}
          label={fill(common.quantityFor, { product: product.title })}
        />
        <span data-testid="line-price" className="grid shrink-0 text-end text-body font-medium tabular-nums text-ink min-landscape:min-w-7xl">
          <span className="col-start-1 row-start-1">
            <Figure value={formatPrice(product.price * line.quantity, product.currency)} pending={updating} />
          </span>
          {/* Room for the largest total, so a wider one never pushes the stepper from under the pointer. */}
          <span aria-hidden="true" className="invisible col-start-1 row-start-1 hidden h-0 min-landscape:block">
            {formatPrice(product.price * limit, product.currency)}
          </span>
        </span>
        <Button.Root type="button" variant="ghost" size="sm" onClick={onRemove} disabled={disabled} focusableWhenDisabled data-remove={line.slug}
          aria-label={fill(text.line.removeProduct, { product: product.title })} className="px-2xs min-landscape:px-md">
          {text.line.remove}
        </Button.Root>
      </div>
    </li>
  );
}

const noCatalogue = () => () => {};

/** What the last change did, for the line announced to the shopper. */
type News = { kind: "quantity" | "removed" | "refused" | "kept" | "limit"; slug: string; title: string; others?: boolean };

function CartPageInner() {
  const store = useCartStore();
  const { cart, lines, persistence, saveTarget } = useCart();
  const [saving, setSaving] = useState(false);
  const pending = useRef(false);
  const ready = useReady();
  const [news, setNews] = useState<News>();
  // Quantities asked for while a write is under way, sent in turn once it ends.
  const queued = useRef(new Map<string, { quantity: number; title: string }>());
  const [wanted, setWanted] = useState<ReadonlyMap<string, { quantity: number }>>(() => new Map());
  const content = useRef<HTMLDivElement>(null);
  // The line whose Remove button takes focus next, or "" for the empty cart.
  const focusNext = useRef<string | null>(null);
  const [discountInput, setDiscountInput] = useState("");

  const hasItems = lines.length > 0;
  const destination = useCartDestination(hasItems);
  const { country } = destination;
  const stepperBlocked = persistence === "conflict" || (!saving && saveTarget === "member" && persistence !== "saved");
  const editsBlocked = saving || stepperBlocked;
  const {
    activeCode: discountCode, pendingReason, checking: discountChecking, checkingSaved,
    staleReason, dismiss, applyError, cancelApply, apply, remove: removeDiscount
  } = useValidatedDiscount(cart, country, SHIPPING_METHOD);
  const quote = useCartQuote({ lines, discountCode, country: checkingSaved ? "" : country, shippingMethod: SHIPPING_METHOD });
  // What the summary last showed. It keeps its shape while a change is saved and priced.
  const [settled, setSettled] = useState<{ quote: QuoteResponse; reason?: string }>();
  if (!saving && quote.status === "ready" && (settled?.quote !== quote.quote || settled.reason !== pendingReason)) {
    setSettled({ quote: quote.quote, reason: pendingReason });
  }
  const updating = Boolean(settled && country && !destination.error && (saving || checkingSaved || quote.status === "loading"));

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

  useEffect(() => {
    const slug = focusNext.current;
    if (slug === null || saving) return;
    focusNext.current = null;
    if (document.activeElement !== document.body) return;
    const buttons = content.current?.querySelectorAll<HTMLElement>("[data-remove]") ?? [];
    const target = slug ? [...buttons].find((button) => button.dataset.remove === slug) : content.current;
    target?.focus();
  }, [saving, lines]);

  useShowFooter(ready && (cart.lines.length === 0 ||
    (Boolean(catalogue) || status === "error") && !destination.loading && quote.status !== "loading"));

  const held = (slug: string) => store.getState().lines.find((line) => line.slug === slug)?.quantity;

  async function write(first?: () => Promise<void>) {
    if (pending.current) return;
    if (!cart.discountCode) cancelApply();
    pending.current = true;
    setSaving(true);
    try {
      await first?.();
      for (const [slug, asked] of queued.current) {
        if (held(slug) === undefined) continue;
        await store.mutate({ type: "setQuantity", slug, quantity: asked.quantity });
        const refused = held(slug) !== asked.quantity;
        // Later presses replace this entry, and are sent on the next turn.
        const latest = queued.current.get(slug);
        queued.current.delete(slug);
        if (refused) {
          // The cart is no longer what the shopper was editing, so nothing else waiting is sent.
          const others = queued.current.size > 0;
          queued.current.clear();
          setNews({ kind: "refused", slug, title: asked.title, others });
        } else if (latest && latest !== asked) queued.current.set(slug, latest);
        else setNews((current) => current?.kind === "limit" && current.slug === slug ? current : { kind: "quantity", slug, title: asked.title });
      }
    } finally {
      queued.current.clear();
      setWanted(new Map());
      pending.current = false;
      setSaving(false);
    }
  }

  function changeQuantity(slug: string, title: string, quantity: number) {
    queued.current.set(slug, { quantity, title });
    setWanted(new Map(queued.current));
    setNews(undefined);
    void write();
  }

  function removeLine(slug: string, title: string) {
    const index = lines.findIndex((line) => line.slug === slug);
    const neighbour = lines[index + 1] ?? lines[index - 1];
    setNews(undefined);
    void write(async () => {
      await store.mutate({ type: "remove", slug });
      const kept = held(slug) !== undefined;
      if (!kept) focusNext.current = neighbour?.slug ?? "";
      setNews({ kind: kept ? "kept" : "removed", slug, title });
    });
  }

  async function handleApplyDiscount(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || editsBlocked) return;
    const ok = await apply(discountInput);
    if (ok) setDiscountInput(current => current === discountInput ? "" : current);
  }

  const emptyState = (
    <EmptyState.Root
      title={common.cart.empty}
      description={text.emptyDescription}
      action={
        <Button.Link href="/shop" size="lg">
          {common.actions.continueShopping}
        </Button.Link>
      }
    />
  );
  if (!ready && cart.lines.length === 0) return <BeforeCart empty={emptyState} loading={text.loading} />;

  const announcement = (
    <p role="status" data-testid="cart-news" className={news && ["refused", "kept", "limit"].includes(news.kind) ? "text-small text-ink" : "sr-only"}>
      {news && !saving && !wanted.size && describe(news)}
    </p>
  );

  function describe({ kind, slug, title, others }: News) {
    const quantity = lines.find((line) => line.slug === slug)?.quantity;
    const product = catalogue?.get(slug);
    // Another tab can remove the item at the same moment.
    const gone = fill(text.news.gone, { product: title });
    if (kind === "limit") return product && fill(text.news.limit, { product: title, reason: fullCartMessage(product) });
    if (kind === "kept") return fill(text.news.notRemoved, { product: title });
    if (kind === "refused") {
      const refusal = quantity === undefined ? gone : fill(text.news.notChanged, { product: title, quantity });
      return others ? `${refusal} ${text.news.othersNotSaved}` : refusal;
    }
    // Wait for the total that goes with this change.
    if (updating || quote.status === "loading") return null;
    const total = quote.status === "ready" ? ` ${fill(text.news.total, { total: formatMoney(quote.quote.breakdown.total, quote.quote.breakdown.currency) })}`
      : quote.status === "error" ? ` ${text.news.totalFailed}` : "";
    if (kind === "removed") return `${fill(text.news.removed, { product: title })}${lines.length ? total : ` ${text.news.empty}`}`;
    return `${quantity === undefined ? gone : fill(text.news.quantity, { product: title, quantity })}${total}`;
  }

  if (cart.lines.length === 0) {
    if (persistence !== "saved" && saveTarget === "browser") return <CartSaveNotice />;
    return (
      <>
        {announcement}
        <div ref={content} tabIndex={-1} className="focus-ring">
          {emptyState}
        </div>
      </>
    );
  }

  const needsAdjustment = lines.length > MAX_CART_LINES ||
    resolvedLines.some(({ product, line }) => !product || line.quantity > unitLimit(product));
  const checkoutReady = !saving && !discountChecking && persistence === "saved" && status === "ready" && !needsAdjustment;
  const reason = updating ? settled?.reason : pendingReason;
  const applied = !reason && !needsAdjustment && (updating || quote.status === "ready");
  const breakdown = updating ? settled?.quote.breakdown : quote.status === "ready" ? quote.quote.breakdown : undefined;
  const summaryFooter = (
    <>
      {staleReason && (
        <Notice.Root tone="error" className="text-small">
          {common.cart.discountRemoved} {platformMessage(staleReason)}{" "}
          <button type="button" onClick={dismiss} className="link-text font-medium">
            {common.actions.dismiss}
          </button>
        </Notice.Root>
      )}

      {reason && <Notice.Root tone="info">{platformMessage(reason)} {text.discount.checkedAgain}</Notice.Root>}
      {cart.discountCode ? (
        <div className="flex flex-wrap items-center justify-between gap-sm text-body text-ink">
          <span className="min-w-0 wrap-anywhere font-medium" role="status">
            {fill(text.discount[applied ? "applied" : persistence === "saved" ? "saved" : "code"], { code: cart.discountCode })}
          </span>
          <button type="button" onClick={removeDiscount} disabled={editsBlocked || (discountChecking && !checkingSaved)}
            className="link-text text-small font-medium disabled:opacity-disabled">
            {text.discount.remove}
          </button>
          {applyError && <Notice.Root tone="error" className="text-small">{applyError}</Notice.Root>}
        </div>
      ) : (
        <form onSubmit={handleApplyDiscount} className="flex flex-col gap-xs">
          <Field.Root label={text.discount.label} id="discount-code" error={applyError}>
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
                {text.discount.apply}
              </Button.Root>
            </div>
          </Field.Root>
        </form>
      )}

      {quote.status === "ready" && checkoutReady ? (
        <Button.Link href={destination.checkoutPath} size="lg" className="w-full justify-center"
          onClick={(event) => {
            if (pending.current || store.getPersistence() !== "saved" || store.getState() !== cart) event.preventDefault();
          }}>
          {text.checkout}
        </Button.Link>
      ) : (
        <Button.Root type="button" size="lg" className="w-full justify-center" disabled>
          {text.checkout}
        </Button.Root>
      )}
    </>
  );

  return (
    <>
      {announcement}
      <div ref={content} className="flex flex-col gap-3xl tablet:grid tablet:grid-cols-summary tablet:items-start">
        <div className="flex min-w-0 flex-col gap-xl">
          <CartSaveNotice />
          {lines.length > MAX_CART_LINES && (
            <Notice.Root tone="error">{formatCount(text.tooManyItems, MAX_CART_LINES)}</Notice.Root>
          )}
          {status === "error" && (
            <Notice.Root tone="error" title={text.shopErrorTitle}>
              {text.shopError}{" "}
              <button type="button" onClick={retry} className="link-text font-medium">
                {common.actions.tryAgain}
              </button>
            </Notice.Root>
          )}
          {!catalogue && status === "checking" && <Notice.Root tone="info">{text.loading}</Notice.Root>}

          {catalogue && (
            <ul className="flex flex-col divide-y divide-line-strong border border-line-strong rounded-card bg-surface">
              {resolvedLines.map((entry) => (
                <CartLineRow
                  key={entry.line.slug}
                  {...entry}
                  disabled={editsBlocked}
                  stepperDisabled={stepperBlocked}
                  wanted={wanted.get(entry.line.slug)?.quantity}
                  updating={wanted.has(entry.line.slug)}
                  onQuantityChange={(quantity) => changeQuantity(entry.line.slug, entry.product?.title ?? entry.line.slug, quantity)}
                  onLimit={() => setNews({ kind: "limit", slug: entry.line.slug, title: entry.product?.title ?? entry.line.slug })}
                  onRemove={() => removeLine(entry.line.slug, entry.product?.title ?? entry.line.sku ?? entry.line.slug)}
                />
              ))}
            </ul>
          )}
        </div>

        {/* Added once the lines are, so they don't push it down as they arrive. */}
        {(catalogue || status === "error") && (
          <section aria-label={common.orderSummary} className="min-w-0 rounded-card border border-line-strong bg-surface">
            <div className="px-xl pt-xl">
              <Field.Root label={destination.delivery ? common.fields.deliveryCountry : common.fields.billingCountry} hint={destination.hint}>
                <Field.Select value={country} disabled={Boolean(destination.error)} onChange={(event) => destination.chooseCountry(event.target.value)}>
                  <option value="">{text.country.placeholder}</option>
                  {SHIPPING_COUNTRIES.map(({ code, name }) => (
                    <option key={code} value={code}>{name}</option>
                  ))}
                </Field.Select>
              </Field.Root>
            </div>
            {needsAdjustment && status === "ready" ? (
              <div className="flex flex-col gap-sm px-xl pb-md pt-xl">
                <h2 className="text-h3 font-medium tracking-ui text-ink">{common.orderSummary}</h2>
                <p role="status" className="text-body text-ink">{text.summary.adjustItems}</p>
              </div>
            ) : breakdown ? (
              <OrderSummary
                className="border-none pb-md"
                breakdown={breakdown}
                discountCode={updating ? cart.discountCode : discountCode}
                note={estimateLabel(country)}
                pending={updating}
              />
            ) : (
              <div className="flex flex-col gap-md px-xl pb-md pt-xl">
                <h2 className="text-h3 font-medium tracking-ui text-ink">{common.orderSummary}</h2>
                {destination.error ? (
                  <Notice.Root tone="error">
                    {destination.error}{" "}
                    <button type="button" onClick={destination.retry} className="link-text font-medium">
                      {common.actions.retry}
                    </button>
                  </Notice.Root>
                ) : !country && !destination.loading ? (
                  <p role="status" className="text-body text-ink">{estimateLabel(country)}</p>
                ) : quote.status === "error" && quote.unavailable ? (
                  <PaymentUnavailable />
                ) : quote.status === "error" ? (
                  <Notice.Root tone="error" title={text.summary.failedTitle}>
                    {platformMessage(quote.message)}{" "}
                    <button type="button" onClick={retry} className="link-text font-medium">
                      {common.cart.retryTotal}
                    </button>
                  </Notice.Root>
                ) : (
                  <p role="status" className="text-body text-ink">{text.summary.calculating}</p>
                )}
              </div>
            )}
            <div className="mx-xl flex flex-col gap-md border-t border-line pb-xl pt-md">{summaryFooter}</div>
          </section>
        )}
      </div>
    </>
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
