import type { Article, ArticleCategory, Author, Faq, PageSettings as PublishedPageSettings, RedirectRule, SiteSettings, Testimonial } from "@three-acts/sdk/content";
import { displayLocale, toPageSettings, toSiteSettings } from "@three-acts/sdk/content";
import { toProduct, toProductCategory, type Product, type ProductCategory } from "@three-acts/sdk/commerce";
import { getContent } from "./index";
import { once, onceBy } from "./loader-cache";
import { site } from "../site";
import { siteLanguage } from "../lib/locale";
import { isClosedBuild } from "./indexing";
import { isRoutableSlug, routable } from "./routable";
import { FAQ_TOPICS } from "../views/faq/topics";

/**
 * Share mapped results across pages for a build or development process.
 * Like the SDK's raw collection cache, each loader allows retry after failure.
 */
export const loadArticles = once(async (): Promise<Article[]> => {
  const client = getContent();
  return routable("Articles", await client.listArticles(), (article) => article.title);
});

export const loadArticle = onceBy(async (slug: string): Promise<Article | null> => {
  const client = getContent();
  return isRoutableSlug(slug) ? client.getArticle(slug) : null;
});

export const loadAuthors = once(async (): Promise<Author[]> => {
  const client = getContent();
  return routable("Authors", await client.listAuthors(), (author) => author.name);
});

export const loadAuthor = onceBy(async (slug: string): Promise<Author | null> => {
  const authors = await loadAuthors();
  return authors.find((author) => author.slug === slug) ?? null;
});

export const loadArticleCategories = once(async (): Promise<ArticleCategory[]> => {
  const client = getContent();
  return routable("Article categories", await client.listArticleCategories(), (category) => category.name);
});

export const loadFaqs = once(async (): Promise<Faq[]> => {
  const faqs = await getContent().listFaqs();
  return faqs.filter(({ question, answer, topic }) => question.trim() && answer.trim() && FAQ_TOPICS.some(({ value }) => value === topic));
});

export const loadTestimonials = once(async (): Promise<Testimonial[]> => {
  const client = getContent();
  return client.listTestimonials();
});

/** Live products only — `toProduct` records with `availability: "discontinued"` are dropped. */
export const loadProducts = once(async (): Promise<Product[]> => {
  const client = getContent();
  const products = await client.listProducts(toProduct);
  return routable("Products", products.filter((product) => product.availability !== "discontinued"), (product) => product.title);
});

export const loadProduct = onceBy(async (slug: string): Promise<Product | null> => {
  const client = getContent();
  return isRoutableSlug(slug) ? client.getProduct(slug, toProduct) : null;
});

export const loadProductCategories = once(async (): Promise<ProductCategory[]> => {
  const client = getContent();
  return routable("Product categories", await client.listProductCategories(toProductCategory), (category) => category.name);
});

type PublishedSettings = SiteSettings & {
  /** The website's default language. `locale` is the language of this build. */
  defaultLocale: string;
  blockAiSearch: boolean;
  blockAiTraining: boolean;
  hideLlmsTxt: boolean;
  /** The clock this website's dates are on, chosen in Source. UTC until someone does. */
  timeZone: string;
};

/** Keep the pinned SDK mapper and read newer controls from the same published row. */
export const loadSiteSettings = once(async (): Promise<PublishedSettings> => {
  const [row] = await getContent().listRecords("site-settings");
  const privateBuild = import.meta.env.SITE_STAGING || import.meta.env.SITE_DRAFT;
  const settings = row ? toSiteSettings(row) : {
    siteName: site.name,
    titleTemplate: `%s · ${site.name}`,
    defaultMetaDescription: site.description,
    twitterHandle: site.twitter,
    locale: site.locale,
    allowIndexing: true,
    allowStagingIndexing: false,
    schemaMarkup: [],
    analytics: null,
    languages: [],
    languageRules: {},
    languagePicker: false
  };
  const closed = isClosedBuild({
    draft: import.meta.env.SITE_DRAFT,
    staging: import.meta.env.SITE_STAGING,
    preview: import.meta.env.SITE_PREVIEW
  }, row?.values);
  const defaultLocale = displayLocale(settings.locale) ?? displayLocale(site.locale) ?? "en-US";
  return {
    ...settings,
    defaultLocale,
    locale: siteLanguage || defaultLocale,
    analytics: privateBuild ? null : settings.analytics,
    allowIndexing: !closed && settings.allowIndexing,
    blockAiSearch: closed || row?.values.blockAiSearch === true,
    blockAiTraining: closed || row?.values.blockAiTraining === true,
    hideLlmsTxt: closed || row?.values.hideLlmsTxt === true,
    timeZone: String(row?.values.timeZone || "UTC")
  };
});

/** The website's own name: its published settings first, then the name in `src/site.ts`. */
export const loadSiteName = once(async (): Promise<string> => (await loadSiteSettings()).siteName || site.name);

export type PageSettings = PublishedPageSettings & { noindex: boolean; offline: boolean };

/** Read `noindex` and `offline` from the same published row. The pinned SDK mapper does not carry them. */
export const loadPageSettings = once(async (): Promise<PageSettings[]> => {
  const rows = await getContent().listRecords("page-settings");
  return rows.flatMap((row) => {
    const page = toPageSettings(row);
    return page ? [{ ...page, noindex: row.values.noindex === true, offline: row.values.offline === true }] : [];
  });
});

/** Tells whether a link leads to a page that staff unpublished. The build leaves that page out. */
export const loadOfflinePages = once(async (): Promise<(href: string) => boolean> => {
  const offline = new Set((await loadPageSettings()).filter((page) => page.offline).map(({ pagePath }) => pagePath));
  return (href) => offline.has(href.replace(/[?#].*$/, ""));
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
