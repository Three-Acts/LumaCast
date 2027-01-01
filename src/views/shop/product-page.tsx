/* eslint-disable react-refresh/only-export-components */
import type { Faq } from "@three-acts/sdk/content";
import type { Product, ProductCategory } from "@three-acts/sdk/commerce";
import { ProductGrid } from "../../components/shop/product-grid";
import { AvailabilityBadge } from "../../components/shop/availability-badge";
import { Badge } from "../../components/ui/badge";
import { Button } from "../../components/ui/button";
import { Disclosure } from "../../components/ui/disclosure";
import { Price } from "../../components/ui/price";
import { Prose } from "../../components/ui/prose";
import { Typography } from "../../components/ui/typography";
import { Section } from "../../components/layout/section";
import { mediaUrl } from "../../lib/media";
import { pagePath } from "../../content/routable";
import { localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import text from "../../text/shop.json";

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
        <a href={localPath(pagePath("/shop/category", category.slug))} className="link-plain w-fit text-small uppercase tracking-eyebrow text-ink">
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
        <Price.Root amount={product.price} compareAtPrice={product.compareAtPrice} currency={product.currency} className="text-h3" />
        <AvailabilityBadge product={product} />
      </div>
      <p className="text-small uppercase tracking-eyebrow text-ink">{fill(text.product.sku, { sku: product.sku })}</p>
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
          <h2 className="text-small font-medium uppercase tracking-eyebrow text-ink">{text.product.descriptionTitle}</h2>
          <Prose.Root body={product.description} />
        </div>
      )}

      {specSheet && (
        <a
          href={specSheet}
          target="_blank"
          rel="noopener noreferrer"
          className="link-text inline-flex items-center gap-xs text-body text-ink"
        >
          {text.product.specSheet}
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
          title={text.product.questionsTitle}
          action={
            <Button.Link href="/faq" variant="ghost" icon="arrow">
              {text.product.faqLink}
            </Button.Link>
          }
        />
        <div className="border-b border-line-strong">
          {items.map((faq) => (
            <Disclosure key={faq.id} title={faq.question}>
              <Prose.Root body={faq.answer} />
            </Disclosure>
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
        <Section.Header title={text.product.relatedTitle} />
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
