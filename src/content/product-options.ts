import { isInventoryCount, isSellingPrice, toProduct, type Product } from "@three-acts/sdk/commerce";
import type { PublishedContentClient } from "@three-acts/sdk/content";
import { getProjectContent } from "./index";

export type ProductComparison =
  | { category: string; skus: readonly string[] }
  | {
      category: string;
      sourceSite: string;
      sellerOrigin: string;
      editions: readonly { storySku: string; localSku?: string }[];
    };

/** Opt in per website. See docs/product-options.md for local and project examples. */
export const productComparisons: readonly ProductComparison[] = [];

/** Keep selection checks when a shopper follows the detail link or uses search. */
export function isProductOption(sku: string, comparisons = productComparisons) {
  return comparisons.some((group) => "skus" in group
    ? group.skus.includes(sku)
    : group.editions.some((edition) => edition.localSku === sku));
}

type LocalOffer = Pick<Product, "slug" | "sku" | "title" | "currency" | "price" | "availability" | "inventory"> & { productId: string };
export type SellerLink = { href: string; host: string };
export type ProductOption = { title: string; summary: string } & (
  | { kind: "local"; offer: LocalOffer; seller?: SellerLink }
  | { kind: "link"; seller: SellerLink }
);

function uniqueProduct(products: readonly Product[], sku: string) {
  const matches = products.filter((product) => product.sku === sku && product.availability !== "discontinued");
  const product = matches[0];
  if (matches.length !== 1 || !product.title.trim() || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(product.slug)) return;
  if (products.some((other) => other !== product && other.slug === product.slug && other.availability !== "discontinued")) return;
  return product;
}

function localOffer(product?: Product): LocalOffer | undefined {
  if (!product?.id.trim() || !isSellingPrice(product.price) || !/^[A-Z]{3}$/.test(product.currency) ||
      !isInventoryCount(product.inventory)) return;
  const { id, slug, sku, title, currency, price, availability, inventory } = product;
  return { productId: id, slug, sku, title, currency, price, availability, inventory };
}

function distinct(skus: readonly string[]) {
  return skus.every((sku) => sku.trim()) && new Set(skus).size === skus.length;
}

/** Build time only. Never use a project's price, stock or slug for local checkout. */
export async function loadProductOptions(
  comparison: ProductComparison | undefined,
  products: readonly Product[],
  project: () => Pick<PublishedContentClient, "listProjectRecords"> = getProjectContent
): Promise<ProductOption[]> {
  if (!comparison) return [];
  const options: ProductOption[] = [];
  if ("skus" in comparison) {
    if (!distinct(comparison.skus)) return [];
    for (const sku of comparison.skus) {
      const product = uniqueProduct(products, sku);
      const offer = localOffer(product);
      if (offer && product) options.push({ kind: "local", title: product.title, summary: product.shortDescription, offer });
    }
    return options;
  }

  // Preview and staging must use only their own snapshots.
  if (import.meta.env?.SITE_DRAFT || import.meta.env?.SITE_STAGING) return [];
  const { sourceSite, sellerOrigin, editions } = comparison;
  if (!sourceSite.trim() || !URL.canParse(sellerOrigin) || !distinct(editions.map(({ storySku }) => storySku)) ||
      !distinct(editions.flatMap(({ localSku }) => localSku === undefined ? [] : [localSku]))) return [];
  const seller = new URL(sellerOrigin);
  if (seller.protocol !== "https:" || seller.origin !== sellerOrigin) return [];

  const records = await project().listProjectRecords("products", sourceSite);
  const stories = records.map((record) => toProduct(record));
  for (const { storySku, localSku } of editions) {
    const story = uniqueProduct(stories, storySku);
    if (!story) continue;
    const { title, shortDescription: summary } = story;
    const offer = localSku && localOffer(uniqueProduct(products, localSku));
    const link = { host: seller.host, href: `${seller.origin}/shop/${encodeURIComponent(story.slug)}` };
    options.push(offer
      ? { kind: "local", title, summary, offer, seller: link }
      : { kind: "link", title, summary, seller: link });
  }
  return options;
}

export function remainingCategoryProducts(products: Product[], options: readonly ProductOption[]) {
  const shown = new Set(options.flatMap((option) => option.kind === "local" ? [option.offer.productId] : []));
  return products.filter((product) => !shown.has(product.id));
}
