import { siteCapabilities } from "../site-capabilities";
import { bodyToPlainText, type Article, type ArticleCategory, type Author, type Faq } from "@three-acts/sdk/content";
import type { Product, ProductCategory, ProductReview } from "@three-acts/sdk/commerce";
import { loadArticles, loadPageSettings, loadProducts, loadSiteName } from "../content/loaders";
import { warnContent, pagePath } from "../content/routable";
import { inSentence, withSiteOffset } from "../lib/format";
import { mostLanguages } from "../lib/locale";
import { indexedUrl } from "../lib/seo";
import { fill } from "../lib/text";
import { canonicalOrigin, site } from "../site";
import aboutText from "../text/about.json";
import accountText from "../text/account.json";
import agenciesText from "../text/agencies.json";
import careersText from "../text/careers.json";
import cartText from "../text/cart.json";
import changelogText from "../text/changelog.json";
import checkoutText from "../text/checkout.json";
import bookText from "../text/book.json";
import bookAppointmentsText from "../text/book-appointments.json";
import bookMultiDayText from "../text/book-multi-day.json";
import bookReservationsText from "../text/book-reservations.json";
import bookSessionsText from "../text/book-sessions.json";
import contactText from "../text/contact.json";
import docsText from "../text/docs.json";
import faqText from "../text/faq.json";
import homeText from "../text/home.json";
import journalText from "../text/journal.json";
import licensesText from "../text/licenses.json";
import notFoundText from "../text/not-found.json";
import orderText from "../text/order.json";
import privacyText from "../text/privacy.json";
import refundsText from "../text/refunds.json";
import shopText from "../text/shop.json";
import signInText from "../text/sign-in.json";
import signUpText from "../text/sign-up.json";
import termsText from "../text/terms.json";
import type { PageMeta, SeoMetadata } from "./types";

/**
 * Every `PageMeta` builder in this file. The static-route builders
 * (`homeMeta`, `aboutMeta`, `faqMeta`, `contactMeta`, `agenciesMeta`,
 * `infoPageMeta`, `shopIndexMeta`, `blogIndexMeta`) overlay a live
 * `page-settings` record over caller-supplied fallback copy via
 * `staticPageMeta`, so they're all `async`. The per-record builders
 * (`productMeta`, `productCategoryMeta`, `articleMeta`, `authorMeta`,
 * `blogCategoryMeta`) take an already-loaded record and need no further
 * content lookup, so they're synchronous. The client-route metas need
 * neither and are plain constants.
 */

/** A full web address or a path on this site. Anything else would take the page out of search. */
function usableCanonical(path: string, value: string | undefined): string | undefined {
  // Older records can carry a stray space around an otherwise good address.
  const address = value?.trim();
  if (!address) return undefined;
  if (!/\s/.test(address) && /^(?:https?:\/\/[^/]|\/(?![/\\]))/i.test(address) && URL.canParse(address, canonicalOrigin)) return address;
  warnContent(`Page settings for ${path} has an unusable canonical URL ${JSON.stringify(value)}. Using the page's own address. Use https://… or a path starting with “/”.`);
  return undefined;
}

/** The languages each file in `src/text` is translated into, found by the build: `{ about: ["fr"] }`. */
const translatedText: Readonly<Record<string, readonly string[]>> = import.meta.env?.TRANSLATED_TEXT ?? {};

type StaticPageMetaOptions = {
  changefreq?: PageMeta["changefreq"];
  priority?: number;
  type?: "website" | "article";
  /** The languages of a page whose words come from published content. Any other follows its file in `src/text`: `/services/web` has `services-web.json`. */
  languages?: readonly string[];
};

/**
 * Builds a `PageMeta` for a static route by overlaying its published
 * `page-settings` record (if any) over `fallback`. `metaTitle` falls back to
 * `searchTitle`, then the caller's title; `metaDescription` and `ogImage`
 * fall back the same way through `searchDescription` and `searchImage`.
 * An empty or unusable `canonicalUrl` falls back to `path`, and `ogTitle`/`ogDescription` to the
 * resolved title/description. `schemaMarkup` passes through when present.
 *
 * A page needs no record to be found: it is indexable and in the sitemap
 * unless its saved record says `noindex` or staff unpublished it.
 */
export async function staticPageMeta(path: string, fallback: { title: string; description: string }, options: StaticPageMetaOptions = {}): Promise<PageMeta> {
  const pages = await loadPageSettings();
  const record = pages.find((page) => page.pagePath === path);

  const title = record?.metaTitle || record?.searchTitle || fallback.title;
  const description = record?.metaDescription || record?.searchDescription || fallback.description;
  const credited = usableCanonical(path, record?.canonicalUrl) || path;
  const { origin, pathname } = new URL(credited, canonicalOrigin);
  // A page that credits another address leaves every language to that address.
  const own = origin === new URL(canonicalOrigin).origin && (pathname.replace(/\/$/, "") || "/") === path;
  const translated = options.languages ?? translatedText[path.slice(1).replaceAll("/", "-") || "home"];
  const ogTitle = record?.ogTitle || title;
  const ogDescription = record?.ogDescription || description;
  const schemaMarkup = record?.schemaMarkup && record.schemaMarkup.length > 0 ? (record.schemaMarkup as Record<string, unknown>[]) : undefined;

  const seo: SeoMetadata = {
    pageDefaults: { path, title: fallback.title, description: fallback.description },
    title,
    description,
    canonicalPath: own ? pathname : credited,
    languages: own ? translated : undefined,
    translated,
    ogTitle,
    ogDescription,
    type: options.type ?? "website",
    noindex: record?.noindex || undefined
  };
  const image = record?.ogImage?.src || record?.searchImage?.src;
  if (image) {
    seo.image = image;
  }
  if (schemaMarkup) {
    seo.structuredData = schemaMarkup;
  }

  return {
    path,
    includeInSitemap: !record?.noindex && !record?.offline,
    changefreq: options.changefreq,
    priority: options.priority,
    seo
  };
}

// --- Static routes -----------------------------------------------------------

type PageCopy = { title: string; description: string };

/** A page's title and description when it has no settings of its own in Source. */
async function pageCopy({ meta }: { meta: PageCopy }): Promise<PageCopy> {
  return { title: meta.title, description: fill(meta.description, { siteName: await loadSiteName() }) };
}

export function homeMeta(): Promise<PageMeta> {
  return staticPageMeta(
    "/",
    { title: homeText.meta.title, description: site.description },
    { changefreq: "weekly", priority: 1 }
  );
}

export async function aboutMeta(): Promise<PageMeta> {
  return staticPageMeta("/about", await pageCopy(aboutText), { changefreq: "monthly", priority: 0.7 });
}

export async function contactMeta(): Promise<PageMeta> {
  return staticPageMeta("/contact", await pageCopy(contactText), { changefreq: "yearly", priority: 0.4 });
}

const BOOKING_PAGES = {
  "/book": bookText,
  "/book/appointments": bookAppointmentsText,
  "/book/reservations": bookReservationsText,
  "/book/sessions": bookSessionsText,
  "/book/multi-day": bookMultiDayText
};

export async function bookMeta(path: keyof typeof BOOKING_PAGES): Promise<PageMeta> {
  return staticPageMeta(path, await pageCopy(BOOKING_PAGES[path]), { changefreq: "monthly", priority: 0.6 });
}

export async function agenciesMeta(): Promise<PageMeta> {
  return staticPageMeta("/agencies", await pageCopy(agenciesText), { changefreq: "monthly", priority: 0.5 });
}

/** The plain information pages. */
const INFO_PAGES = {
  "/docs": docsText,
  "/licenses": licensesText,
  "/refunds": refundsText,
  "/terms": termsText,
  "/privacy": privacyText,
  "/careers": careersText,
  "/changelog": changelogText
};

export type InfoPagePath = keyof typeof INFO_PAGES;
export const INFO_PAGE_PATHS = Object.keys(INFO_PAGES) as InfoPagePath[];

export async function infoPageMeta(path: InfoPagePath): Promise<PageMeta> {
  return staticPageMeta(path, await pageCopy(INFO_PAGES[path]), { changefreq: "yearly", priority: 0.3 });
}

export async function shopIndexMeta(): Promise<PageMeta> {
  return staticPageMeta("/shop", await pageCopy(shopText), { changefreq: "daily", priority: 0.9, languages: mostLanguages(await loadProducts()) });
}

export async function blogIndexMeta(): Promise<PageMeta> {
  const copy = await pageCopy(journalText);
  if (import.meta.env?.JOURNAL_SOURCE_SITE) copy.description = journalText.meta.projectDescription;
  return staticPageMeta("/blog", copy, { changefreq: "daily", priority: 0.8, languages: mostLanguages(await loadArticles()) });
}

/** FAQPage JSON-LD from the live `faqs`. */
export async function faqMeta(faqs: readonly Faq[]): Promise<PageMeta> {
  const base = await staticPageMeta("/faq", await pageCopy(faqText), { changefreq: "monthly", priority: 0.5, languages: mostLanguages(faqs) });
  if (faqs.length === 0) {
    return base;
  }
  const faqLd = {
    "@type": "FAQPage",
    mainEntity: faqs.map((faq) => ({
      "@type": "Question",
      name: faq.question,
      // Answers are rich text; structured data carries their plain text.
      acceptedAnswer: { "@type": "Answer", text: bodyToPlainText(faq.answer) }
    }))
  };
  const nodes = [base.seo.structuredData ?? []].flat();
  const page = nodes.find((entry) => entry["@type"] === "FAQPage");
  const extra = nodes.filter((entry) => entry !== page);
  return { ...base, seo: { ...base.seo, structuredData: [{ ...page, ...faqLd }, ...extra] } };
}

// --- Shop ----------------------------------------------------------------------

export function productCategoryMeta(category: ProductCategory, siteName: string): PageMeta {
  const path = pagePath("/shop/category", category.slug);
  return {
    path,
    includeInSitemap: true,
    changefreq: "weekly",
    priority: 0.6,
    seo: {
      title: `${category.name}`,
      description: category.description || fill(shopText.categoryDescription, { category: inSentence(category.name), siteName }),
      canonicalPath: path,
      languages: category.languages,
      image: category.image?.src,
      type: "website"
    }
  };
}

const AVAILABILITY_SCHEMA: Record<Product["availability"], string> = {
  in_stock: "https://schema.org/InStock",
  low_stock: "https://schema.org/LimitedAvailability",
  out_of_stock: "https://schema.org/OutOfStock",
  preorder: "https://schema.org/PreOrder",
  discontinued: "https://schema.org/Discontinued"
};

/** Product JSON-LD (offers, availability) with an `aggregateRating` when `reviews` is given and non-empty. */
export function productMeta(product: Product, reviews?: readonly ProductReview[]): PageMeta {
  const path = pagePath("/shop", product.slug);
  // The full description is rich text; as a fallback it is used as plain text.
  const description = product.shortDescription || bodyToPlainText(product.description).replace(/\s+/g, " ").trim();

  const structuredData: Record<string, unknown> = {
    "@type": "Product",
    name: product.title,
    description,
    sku: product.sku,
    image: product.images.map((image) => image.src),
    offers: {
      "@type": "Offer",
      url: indexedUrl(path, product.languages),
      priceCurrency: product.currency,
      price: product.price.toFixed(2),
      availability: AVAILABILITY_SCHEMA[product.availability],
      itemCondition: "https://schema.org/NewCondition"
    }
  };

  if (reviews && reviews.length > 0) {
    const average = reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
    structuredData.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: Number(average.toFixed(1)),
      reviewCount: reviews.length
    };
  }

  return {
    path,
    includeInSitemap: true,
    changefreq: "weekly",
    priority: 0.7,
    seo: {
      title: `${product.title}`,
      description,
      canonicalPath: path,
      languages: product.languages,
      image: product.images[0]?.src,
      type: "website",
      structuredData
    }
  };
}

// --- Journal ---------------------------------------------------------------------

export function blogCategoryMeta(category: ArticleCategory, siteName: string): PageMeta {
  const path = pagePath("/blog/category", category.slug);
  return {
    path,
    includeInSitemap: true,
    changefreq: "weekly",
    priority: 0.5,
    seo: {
      title: fill(journalText.categoryMetaTitle, { category: category.name }),
      description: category.description || fill(journalText.categoryDescription, { category: inSentence(category.name), siteName }),
      canonicalPath: path,
      languages: category.languages,
      type: "website"
    }
  };
}

/** Person JSON-LD. */
export function authorMeta(author: Author, siteName: string): PageMeta {
  const path = pagePath("/authors", author.slug);
  const sameAs = [
    author.websiteUrl,
    author.xHandle ? `https://x.com/${author.xHandle.replace(/^@/, "")}` : undefined,
    author.instagramHandle ? `https://www.instagram.com/${author.instagramHandle.replace(/^@/, "")}` : undefined,
    author.linkedinUrl
  ].filter((value): value is string => Boolean(value));

  const structuredData: Record<string, unknown> = {
    "@type": "Person",
    name: author.name,
    url: indexedUrl(path, author.languages)
  };
  if (author.role) structuredData.jobTitle = author.role;
  if (author.bio) structuredData.description = author.bio;
  if (author.avatar?.src) structuredData.image = author.avatar.src;
  if (sameAs.length > 0) structuredData.sameAs = sameAs;

  return {
    path,
    includeInSitemap: true,
    changefreq: "monthly",
    priority: 0.3,
    seo: {
      title: `${author.name}`,
      description: author.bio || fill(journalText.authorDescription, { author: author.name, role: author.role || journalText.writer, siteName }),
      canonicalPath: path,
      languages: author.languages,
      image: author.avatar?.src,
      journalImage: author.avatar,
      type: "website",
      structuredData
    }
  };
}

/** BlogPosting JSON-LD with a Person (or, absent an `author`, Organization) author. */
export function articleMeta(article: Article, author: Author | undefined, siteName: string): PageMeta {
  const path = pagePath("/blog", article.slug);
  const description = article.seoDescription || article.excerpt;
  const lastmod = article.updatedAt || article.publishedAt;

  const authorNode = author
    ? { "@type": "Person", name: author.name, url: indexedUrl(pagePath("/authors", author.slug), author.languages) }
    : { "@type": "Organization", name: siteName };

  const structuredData: Record<string, unknown> = {
    "@type": "BlogPosting",
    headline: article.title,
    description,
    datePublished: withSiteOffset(article.publishedAt),
    dateModified: withSiteOffset(lastmod),
    author: authorNode,
    mainEntityOfPage: indexedUrl(path, article.languages)
  };
  if (article.coverImage?.src) {
    structuredData.image = article.coverImage.src;
  }

  return {
    path,
    includeInSitemap: true,
    changefreq: "monthly",
    priority: 0.6,
    seo: {
      title: article.seoTitle || article.title,
      description,
      canonicalPath: path,
      languages: article.languages,
      image: article.coverImage?.src,
      journalImage: article.coverImage,
      type: "article",
      keywords: article.tags,
      lastmod,
      structuredData
    }
  };
}

// --- Client routes (never prerendered with data — SPA shells) --------------------

function clientRouteMeta(path: string, { meta }: { meta: PageCopy }): PageMeta {
  return {
    path,
    includeInSitemap: false,
    seo: { title: meta.title, description: meta.description, canonicalPath: path, noindex: true }
  };
}

export const cartMeta = clientRouteMeta("/cart", cartText);
export const checkoutMeta = clientRouteMeta("/checkout", checkoutText);
export const checkoutCompleteMeta = clientRouteMeta("/checkout/complete", orderText);
export const signInMeta = clientRouteMeta("/sign-in", signInText);
export const signUpMeta = clientRouteMeta("/sign-up", signUpText);
export const accountMeta = clientRouteMeta("/account", siteCapabilities.commerce ? accountText : {
  meta: { title: accountText.meta.title, description: accountText.meta.profileDescription }
});
export const notFoundMeta = clientRouteMeta("/404", notFoundText);
