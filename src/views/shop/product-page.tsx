/* eslint-disable react-refresh/only-export-components */
import type { Faq } from "@three-acts/sdk/content";
import type { Product, ProductCategory } from "@three-acts/sdk/commerce";
import { ProductGrid } from "../../components/shop/product-grid";
import { AvailabilityBadge } from "../../components/shop/availability-badge";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Price } from "../../components/ui/price";
import { Prose } from "../../components/ui/prose";
import { Typography } from "../../components/ui/typography";
import { Section } from "../../components/layout/section";
import { mediaUrl } from "../../lib/media";

/**
 * `/shop/[slug]`'s static content, split into small pieces rather than one
 * component (dot-notation, matching the rest of the UI kit) because the
 * page's right column interleaves two islands — the review-count summary
 * and the add-to-cart control — between these static blocks. `pages/shop/
 * [slug].astro` renders `Header`, the summary island, `Pricing`, the
 * add-to-cart island, then `Details` as siblings in one flex column, so the
 * document order alone produces the right layout with no JSX passed as a
 * prop from `.astro` (see the storefront build contract's gotchas).
 */

type HeaderProps = { product: Product; category?: ProductCategory };

/** Category link (when the product's category resolved) + the product's `<h1>`. */
function Header({ product, category }: HeaderProps) {
  return (
    <div className="flex flex-col gap-sm">
      {category && (
        <a href={`/shop/category/${category.slug}`} className="focus-ring w-fit text-small uppercase tracking-eyebrow text-ink hover:underline">
          {category.name}
        </a>
      )}
      <Typography.Title as="h1">{product.title}</Typography.Title>
    </div>
  );
}

/** Price (with compare-at), availability badge, SKU and the short description. */
function Pricing({ product }: { product: Product }) {
  return (
    <div className="flex flex-col gap-sm">
      <div className="flex flex-wrap items-center gap-sm">
        <Price.Root amount={product.price} compareAtPrice={product.compareAtPrice} currency={product.currency} />
        <AvailabilityBadge product={product} />
      </div>
      <p className="text-small uppercase tracking-eyebrow text-ink">SKU: {product.sku}</p>
      <p className="text-body text-ink">{product.shortDescription}</p>
    </div>
  );
}

/** The published description is the offer. Categories and tags do not establish terms. */
function Details({ product }: { product: Product }) {
  const specSheet = mediaUrl(product.specSheet?.src);
  const video = mediaUrl(product.video?.src);

  return (
    <div className="flex flex-col gap-xl">
      {product.description.trim() && (
        <div className="flex flex-col gap-md rounded-card border border-line-strong bg-surface p-xl">
          <h2 className="text-small font-medium uppercase tracking-eyebrow text-ink">What you get</h2>
          <Prose.Root body={product.description} />
        </div>
      )}

      {specSheet && (
        <a
          href={specSheet}
          target="_blank"
          rel="noopener noreferrer"
          className="focus-ring inline-flex w-fit items-center gap-xs text-body text-ink underline decoration-hairline underline-offset-sm hover:no-underline"
        >
          View spec sheet
        </a>
      )}

      {video && (
        <video controls preload="metadata" className="aspect-video w-full rounded-media border border-line-strong bg-block">
          <source src={video} type={product.video?.contentType || undefined} />
        </video>
      )}

      {product.tags.length > 0 && (
        <ul className="flex flex-wrap gap-xs">
          {product.tags.map((tag) => (
            <li key={tag}>
              <Badge.Root>{tag}</Badge.Root>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Questions" — up to 4 `topic: "products"` FAQs as a zero-JS `<details>` disclosure list, linking to the full `/faq` page. */
function Questions({ faqs }: { faqs: Faq[] }) {
  const items = faqs.filter((faq) => faq.topic === "products").slice(0, 4);
  if (items.length === 0) {
    return null;
  }
  return (
    <Section.Root>
      <Section.Container className="max-w-article">
        <Section.Header
          title="Questions"
          action={
            <Button.Link href="/faq" variant="ghost" icon="arrow">
              See all FAQs
            </Button.Link>
          }
        />
        <div className="flex flex-col border-t border-line-strong">
          {items.map((faq) => (
            <details key={faq.id} className="group border-b border-line-strong py-lg">
              <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-md text-body font-medium text-ink [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span aria-hidden="true" className="shrink-0 text-h3 leading-none text-ink">
                  +
                </span>
              </summary>
              <div className="mt-md">
                <Prose.Root body={faq.answer} />
              </div>
            </details>
          ))}
        </div>
      </Section.Container>
    </Section.Root>
  );
}

/** "Related pieces" — the related-products grid. Renders nothing when there are none. */
function Related({ products }: { products: Product[] }) {
  if (products.length === 0) {
    return null;
  }
  return (
    <Section.Root>
      <Section.Container>
        <Section.Header title="Related pieces" />
        <ProductGrid products={products} />
      </Section.Container>
    </Section.Root>
  );
}

export const ProductPage = {
  Header,
  Pricing,
  Details,
  Questions,
  Related
};

export default ProductPage;
