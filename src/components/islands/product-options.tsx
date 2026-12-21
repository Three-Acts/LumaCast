import { useSyncExternalStore } from "react";
import { isInventoryCount, isSellingPrice } from "@three-acts/sdk/commerce";
import type { ProductOption, SellerLink } from "../../content/product-options";
import { AppProviders } from "../../lib/providers";
import { CartSaveNotice } from "../checkout/cart-save-notice";
import { getCatalogue, getStaticCatalogue, subscribeCatalogue } from "../checkout/product-catalogue";
import { Grid } from "../layout/grid";
import { Button } from "../ui/button";
import { Price } from "../ui/price";
import { AddToCart } from "./add-to-cart";

function SellerAction({ title, seller }: { title: string; seller: SellerLink }) {
  return (
    <Button.Link href={seller.href} variant="secondary" icon="arrow"
      className="w-fit max-w-full self-start whitespace-normal wrap-anywhere">
      Buy {title} on {seller.host}
    </Button.Link>
  );
}

function LocalEdition({ title, offer, seller }: Extract<ProductOption, { kind: "local" }>) {
  const { products } = useSyncExternalStore(subscribeCatalogue, getCatalogue, getStaticCatalogue);
  const live = products?.get(offer.slug);
  if (products && (!live || live.id !== offer.productId || live.sku !== offer.sku ||
    !isSellingPrice(live.price) || !isInventoryCount(live.inventory) || !/^[A-Z]{3}$/.test(live.currency))) {
    return seller ? <SellerAction title={title} seller={seller} />
      : <p role="status" className="text-body text-ink">This edition is no longer available.</p>;
  }
  const current = live ? { ...offer, price: live.price, currency: live.currency } : offer;
  return (
    <div className="flex flex-col gap-md">
      <div className="flex flex-wrap items-baseline gap-x-md gap-y-xs">
        <Price.Root amount={current.price} currency={current.currency} className="text-h3" />
        <a
          href={`/shop/${current.slug}`}
          className="focus-ring text-small text-ink underline decoration-hairline underline-offset-sm"
        >
          {current.title === title ? <>View details<span className="sr-only"> for {title}</span></> : `View ${current.title}`}
        </a>
      </div>
      <AddToCart product={current} showSaveNotice={false} />
    </div>
  );
}

/** Each edition owns its quantity, live availability check and feedback. */
export function ProductOptions({ options }: { options: ProductOption[] }) {
  return (
    <div className="flex flex-col gap-md">
      <Grid.Root cols={2}>
        {options.map((option, index) => (
          <section
            key={option.kind === "local" ? option.offer.productId : option.seller.href}
            aria-labelledby={`edition-${index}`}
            className="flex min-w-0 flex-col gap-md border-t border-line-strong pt-xl min-landscape:row-span-3 min-landscape:grid min-landscape:grid-rows-subgrid"
          >
            <h3 id={`edition-${index}`} className="text-h3 font-medium text-ink">{option.title}</h3>
            <p className="max-w-measure text-body text-ink">{option.summary}</p>
            {option.kind === "local" ? <LocalEdition {...option} /> : <SellerAction {...option} />}
          </section>
        ))}
      </Grid.Root>
      {!import.meta.env?.SITE_READ_ONLY && options.some((option) => option.kind === "local") && (
        <AppProviders><CartSaveNotice /></AppProviders>
      )}
    </div>
  );
}
