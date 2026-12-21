import { useState, useSyncExternalStore } from "react";
import { useCart, useCartStore } from "@three-acts/sdk/commerce/react";
import { MAX_CART_LINES, type Cart, type CartMutationResult, type ProductAvailability } from "@three-acts/sdk/commerce";
import { AppProviders } from "../../lib/providers";
import { formatMoney } from "../../lib/format";
import { addRejectionMessage, unitLimit, fullCartMessage, lineLimitMessage } from "../checkout/cart-limits";
import { CartSaveNotice } from "../checkout/cart-save-notice";
import { getCatalogue, getStaticCatalogue, loadProducts, refreshProducts, subscribeCatalogue } from "../checkout/product-catalogue";
import { QuantityStepper } from "../checkout/quantity-stepper";
import { Button } from "../ui/button";

/** Serializable static estimate. Pilot options additionally bind an exact sellable ID and SKU. */
export type AddToCartProduct = {
  slug: string;
  productId?: string;
  sku?: string;
  title: string;
  price: number;
  currency: string;
  availability: ProductAvailability;
  inventory: number;
  image?: { src: string; alt: string };
};

type AddToCartProps = { product: AddToCartProduct; showSaveNotice?: boolean };

function AddToCartInner({ product, showSaveNotice = true }: AddToCartProps) {
  const store = useCartStore();
  const { cart, lines, persistence, saveTarget } = useCart();
  const [requested, setRequested] = useState(1);
  const [adding, setAdding] = useState(false);
  const [message, setMessage] = useState("");
  const [rejected, setRejected] = useState<{ cart: Cart; reason: CartMutationResult["reason"] }>();
  const [addedRevision, setAddedRevision] = useState<string>();
  const catalogue = useSyncExternalStore(subscribeCatalogue, getCatalogue, getStaticCatalogue);
  const live = catalogue.products?.get(product.slug);
  const current = live ?? product;
  const missing = catalogue.products && !live;
  const changed = live && ((product.productId && live.id !== product.productId) || (product.sku && live.sku !== product.sku));
  const max = missing || changed ? 0 : unitLimit(current);
  const existing = lines.find((line) => line.slug === product.slug);
  const wrongOption = existing && (existing.productId || product.productId) &&
    (existing.productId !== product.productId || existing.sku !== product.sku);
  const held = existing?.quantity ?? 0;
  const lineLimit = !held && lines.length >= MAX_CART_LINES;
  const rejection = rejected?.cart === cart ? addRejectionMessage(rejected.reason, persistence, saveTarget) : "";
  const remaining = Math.max(0, max - held);
  const quantity = Math.min(requested, remaining);
  const added = addedRevision && addedRevision === store.getLineRevision(product.slug) && persistence === "saved";
  const checking = catalogue.status === "checking";
  const failed = catalogue.status === "error";
  const unavailable = missing || changed || wrongOption || current.availability === "discontinued";
  const buttonLabel = failed ? "Check availability" : checking && !adding ? "Checking stock…"
    : unavailable ? "Unavailable" : !max ? "Sold out" : !remaining ? "In your cart" : lineLimit ? "Cart limit reached" : "Add to cart";
  const stockMessage = wrongOption ? "A different version of this item is in your cart. Remove it before adding this one."
    : unavailable ? "This item is no longer available." : !max ? "This item is currently out of stock."
    : held > max ? `Only ${max} available. Adjust your cart before checkout.`
    : !remaining ? fullCartMessage(current)
    : lineLimit ? lineLimitMessage
    : held && remaining <= 5 ? `${held} in your cart. You can add ${remaining} more.`
    : held ? `${held} in your cart.` : "";

  async function handleAdd() {
    const principal = store.getPrincipal();
    setMessage("");
    setRejected(undefined);
    setAddedRevision(undefined);
    setAdding(true);
    try {
      const products = await loadProducts({ fresh: true });
      if (principal !== store.getPrincipal()) return;
      const target = products.find((candidate) => candidate.slug === product.slug);
      if (!target || (product.sku && product.sku !== target.sku) || (product.productId && target.id !== product.productId)) return;
      if (target.price !== current.price || target.currency !== current.currency) {
        setMessage("The price changed. Review it before adding this item.");
        return;
      }
      const result = await store.mutate({
        type: "add", slug: product.slug, quantity, maxQuantity: unitLimit(target),
        ...(product.productId ? { productId: product.productId, sku: product.sku } : {})
      });
      if (principal !== store.getPrincipal()) return;
      if (result.ok || result.reason === "temporary") {
        setAddedRevision(store.getLineRevision(product.slug));
        setRequested(1);
      } else if (result.reason === "stock") {
        setMessage("Availability changed. Check the quantity and try again.");
      } else if (result.reason === "identity") {
        setMessage("A different version of this item is in your cart. Remove it before adding this one.");
      } else {
        setRejected({ cart: store.getState(), reason: result.reason });
      }
    } catch {
      // Catalogue failures are shared with the static stock badges and offer a retry below.
      if (getCatalogue().status !== "error") setMessage("We couldn’t update your cart. Please try again.");
    } finally {
      setAdding(false);
    }
  }

  return (
    <div className="flex flex-col gap-sm">
      {live && (live.price !== product.price || live.currency !== product.currency) && !changed && (
        <p className="text-body font-medium text-ink">Current price {formatMoney(live.price, live.currency)}</p>
      )}
      <div className="flex flex-wrap items-center gap-sm">
        {remaining > 0 && !unavailable && !lineLimit && !failed && (
          <QuantityStepper
            quantity={quantity}
            onChange={(value) => { setRequested(value); setMessage(""); setAddedRevision(undefined); }}
            max={remaining}
            size="md"
            disabled={adding || checking}
            label={`Quantity for ${product.title}`}
          />
        )}
        <Button.Root
          type="button"
          disabled={!failed && Boolean(checking || unavailable || !remaining || lineLimit || persistence === "conflict")}
          focusableWhenDisabled
          loading={adding}
          onClick={failed ? refreshProducts : handleAdd}
          className="flex-1 aria-disabled:hover:bg-ink aria-disabled:hover:text-surface min-landscape:flex-none"
        >
          {buttonLabel}
        </Button.Root>
      </div>
      <div role="status" className="text-small text-ink">
        {failed ? "We couldn’t check stock. Try again before adding this item."
          : checking ? (adding ? "Checking availability…" : "Confirming availability…")
          : <>
              {added && remaining > 0 && "Added. "}
              {message && remaining > 0 && !unavailable && <span>{message} </span>}
              {rejection || stockMessage}{" "}
              {(held > 0 || lineLimit || rejection) && persistence === "saved" && (
                <a href="/cart" className="focus-ring whitespace-nowrap font-medium underline decoration-hairline underline-offset-sm">View cart</a>
              )}
            </>}
      </div>
      {showSaveNotice && <CartSaveNotice />}
    </div>
  );
}

export function AddToCart(props: AddToCartProps) {
  if (import.meta.env?.SITE_READ_ONLY) {
    return (
      <div className="flex flex-col items-start gap-sm">
        <Button.Root type="button" disabled className="disabled:hover:bg-ink disabled:hover:text-surface">
          Add to cart
        </Button.Root>
        <p className="text-small text-ink">Shopping is disabled in preview.</p>
      </div>
    );
  }
  return (
    <AppProviders shopping>
      <AddToCartInner {...props} />
    </AppProviders>
  );
}

export default AddToCart;
