import type { Article, ArticleCategory, Author, Faq, PageSettings, RedirectRule, SiteSettings, Testimonial } from "@three-acts/sdk/content";
import { toProduct, toProductCategory, type Product, type ProductCategory } from "@three-acts/sdk/commerce";
import { getContent } from "./index";
import { once, onceBy } from "./loader-cache";
import { site } from "../site";
import { displayLocale } from "@three-acts/sdk/content";
import { faqEditions } from "./faq-languages";

/**
 * Share mapped results across pages for a build or development process.
 * Like the SDK's raw collection cache, each loader allows retry after failure.
 */
export const loadArticles = once(async (): Promise<Article[]> => {
  const client = getContent();
  return client.listArticles();
});

export const loadArticle = onceBy(async (slug: string): Promise<Article | null> => {
  const client = getContent();
  return client.getArticle(slug);
});

export const loadAuthors = once(async (): Promise<Author[]> => {
  const client = getContent();
  return client.listAuthors();
});

export const loadAuthor = onceBy(async (slug: string): Promise<Author | null> => {
  const authors = await loadAuthors();
  return authors.find((author) => author.slug === slug) ?? null;
});

export const loadArticleCategories = once(async (): Promise<ArticleCategory[]> => {
  const client = getContent();
  return client.listArticleCategories();
});

export const loadFaqEditions = once(async () => {
  const previewId = import.meta.env.SITE_DRAFT ? process.env.DRAFT_FAQ_ID : undefined;
  const [rows, settings, baseline] = await Promise.all([
    getContent().listRecords("faqs"),
    loadSiteSettings(),
    previewId ? getContent().listRecords("preview-faq-baseline") : []
  ]);
  return faqEditions(rows, settings, previewId, baseline[0]);
});

export const loadFaqs = once(async (): Promise<Faq[]> => (await loadFaqEditions()).originals);

export const loadTestimonials = once(async (): Promise<Testimonial[]> => {
  const client = getContent();
  return client.listTestimonials();
});

/** Live products only — `toProduct` records with `availability: "discontinued"` are dropped. */
export const loadProducts = once(async (): Promise<Product[]> => {
  const client = getContent();
  const products = await client.listProducts(toProduct);
  return products.filter((product) => product.availability !== "discontinued");
});

export const loadProduct = onceBy(async (slug: string): Promise<Product | null> => {
  const client = getContent();
  return client.getProduct(slug, toProduct);
});

export const loadProductCategories = once(async (): Promise<ProductCategory[]> => {
  const client = getContent();
  return client.listProductCategories(toProductCategory);
});

/** Falls back to `site.ts`'s static brand defaults when the API has no live `site-settings` record. */
export const loadSiteSettings = once(async (): Promise<SiteSettings> => {
  const client = getContent();
  const settings = await client.getSiteSettings();
  const locale = displayLocale(settings?.locale) ?? displayLocale(site.locale) ?? "en-US";
  if (settings) {
    return import.meta.env.SITE_STAGING ? { ...settings, locale, allowIndexing: false, analytics: null } : { ...settings, locale };
  }
  return {
    siteName: site.name,
    titleTemplate: `%s · ${site.name}`,
    defaultMetaDescription: site.description,
    twitterHandle: site.twitter,
    locale,
    allowIndexing: !import.meta.env.SITE_STAGING,
    schemaMarkup: [],
    analytics: null
  };
});

export const loadPageSettings = once(async (): Promise<PageSettings[]> => {
  const client = getContent();
  return client.listPageSettings();
});

export const loadRedirects = once(async (): Promise<RedirectRule[]> => {
  const client = getContent();
  return client.listRedirects();
});

function tagOverlap(a: readonly string[], b: readonly string[]): number {
  const setA = new Set(a);
  return b.reduce((count, tag) => count + (setA.has(tag) ? 1 : 0), 0);
}

/** Same category first, then the highest tag overlap, then the source list's own order. Never includes `article` itself. */
export function relatedArticles(article: Article, all: readonly Article[], count: number): Article[] {
  const others = all.filter((candidate) => candidate.slug !== article.slug);
  const sameCategory = others.filter((candidate) => candidate.categorySlug === article.categorySlug);
  const rest = others.filter((candidate) => candidate.categorySlug !== article.categorySlug);
  const byOverlap = rest
    .map((candidate) => ({ candidate, overlap: tagOverlap(article.tags, candidate.tags) }))
    .filter((entry) => entry.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .map((entry) => entry.candidate);
  return [...sameCategory, ...byOverlap].slice(0, count);
}

/** Same category first, then the highest tag overlap, then the source list's own order. Never includes `product` itself. */
export function relatedProducts(product: Product, all: readonly Product[], count: number): Product[] {
  const others = all.filter((candidate) => candidate.slug !== product.slug);
  const sameCategory = others.filter((candidate) => candidate.categorySlug === product.categorySlug);
  const rest = others.filter((candidate) => candidate.categorySlug !== product.categorySlug);
  const byOverlap = rest
    .map((candidate) => ({ candidate, overlap: tagOverlap(product.tags, candidate.tags) }))
    .filter((entry) => entry.overlap > 0)
    .sort((a, b) => b.overlap - a.overlap)
    .map((entry) => entry.candidate);
  return [...sameCategory, ...byOverlap].slice(0, count);
}
