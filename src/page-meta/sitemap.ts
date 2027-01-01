import { loadArticleCategories, loadArticles, loadAuthors, loadFaqs, loadProductCategories, loadProducts, loadSiteName, loadSiteSettings } from "../content/loaders";
import { canonicalOrigin, site } from "../site";
import { bookingPages, isSiteLinkEnabled, siteCapabilities } from "../site-capabilities";
import {
  aboutMeta,
  articleMeta,
  authorMeta,
  blogCategoryMeta,
  blogIndexMeta,
  bookMeta,
  contactMeta,
  faqMeta,
  homeMeta,
  infoPageMeta,
  INFO_PAGE_PATHS,
  productCategoryMeta,
  productMeta,
  shopIndexMeta,
  agenciesMeta
} from "./builders";
import type { PageMeta } from "./types";

/**
 * Every sitemap-worthy page: the static routes (unless their
 * `page-settings` record says `noindex` — see `staticPageMeta`) plus every live
 * product, product category, article, article category and author. Used by
 * `sitemap.xml` and `llms.txt`.
 */
export async function getSitemapPages(): Promise<PageMeta[]> {
  if (!(await loadSiteSettings()).allowIndexing) return [];

  const [products, productCategories, articles, articleCategories, authors, faqs, siteName] = await Promise.all([
    siteCapabilities.commerce ? loadProducts() : [],
    siteCapabilities.commerce ? loadProductCategories() : [],
    loadArticles(),
    loadArticleCategories(),
    loadAuthors(),
    loadFaqs(),
    loadSiteName()
  ]);

  const staticPages = await Promise.all([
    homeMeta(),
    ...(siteCapabilities.commerce ? [shopIndexMeta()] : []),
    blogIndexMeta(),
    aboutMeta(),
    contactMeta(),
    ...bookingPages.map(({ path }) => bookMeta(path)),
    agenciesMeta(),
    faqMeta(faqs),
    ...INFO_PAGE_PATHS.filter((path) => isSiteLinkEnabled(path)).map((path) => infoPageMeta(path))
  ]);

  const pages: PageMeta[] = [...staticPages];

  for (const category of productCategories) {
    pages.push(productCategoryMeta(category, siteName));
  }
  for (const product of products) {
    pages.push(productMeta(product));
  }
  for (const category of articleCategories) {
    pages.push(blogCategoryMeta(category, siteName));
  }
  for (const article of articles) {
    const author = authors.find((candidate) => candidate.slug === article.authorSlug);
    pages.push(articleMeta(article, author, siteName));
  }
  for (const author of authors) {
    pages.push(authorMeta(author, siteName));
  }

  return pages.filter((page) => {
    if (!page.includeInSitemap || page.seo.noindex) return false;
    const route = new URL(page.path, site.url);
    const canonical = URL.parse(page.seo.canonicalPath, canonicalOrigin);
    // Alias pages leave discovery to their canonical target's own indexing policy.
    // A staging copy of a live site is such an alias, so it advertises no sitemap.
    return canonical?.origin === route.origin
      && canonical.pathname.replace(/\/+$/, "") === route.pathname.replace(/\/+$/, "");
  });
}
