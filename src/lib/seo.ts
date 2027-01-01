import { applyTitleTemplate } from "@three-acts/sdk/cms";
import type { SiteSettings } from "@three-acts/sdk/content";
import { canonicalOrigin, site } from "../site";
import type { SeoMetadata } from "../page-meta/types";
import { mediaUrl, projectMediaUrl } from "./media";
import { journalImageRecord } from "../content/journal";
import { localPath, siteLanguage } from "./locale";

const mediaProperties = new Set(["image", "logo", "thumbnailUrl", "contentUrl", "embedUrl"]);

function filterMediaProperties(key: string, value: unknown): unknown {
  if (mediaProperties.has(key)) {
    if (typeof value === "string") return mediaUrl(value);
    if (Array.isArray(value)) {
      const filtered = value.flatMap((entry) => typeof entry === "string" ? mediaUrl(entry) ?? [] : [entry]);
      return filtered.length ? filtered : undefined;
    }
  }
  return value;
}

/** Escape a JSON-LD payload so it cannot break out of the <script> element. */
export function escapeJsonLd(value: unknown, journalImage?: SeoMetadata["journalImage"]) {
  const record = journalImageRecord(journalImage);
  return JSON.stringify(value, (key, entry) =>
    record && key === "image" && entry === journalImage?.src
      ? projectMediaUrl(record, entry)
      : filterMediaProperties(key, entry)
  ).replaceAll("<", "\\u003c").replaceAll(">", "\\u003e").replaceAll("&", "\\u0026");
}

function absolute(pathOrUrl: string, base: string) {
  return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : new URL(pathOrUrl, base).toString();
}

function asObjectArray(value: readonly unknown[]): Record<string, unknown>[] {
  return value.filter((entry): entry is Record<string, unknown> => typeof entry === "object" && entry !== null);
}

/** Open Graph accepts language_TERRITORY. Do not guess a country for a language-only page. */
export function openGraphLocale(tag: string): string | undefined {
  const { language, region } = new Intl.Locale(tag);
  return region ? `${language}_${region}` : undefined;
}

/** The address search engines should index: the page itself once it can be read in this language, otherwise the original. */
export function indexedUrl(path: string, languages: readonly string[] = []): string {
  return absolute(languages.includes(siteLanguage) ? localPath(path) : path, canonicalOrigin);
}

/** One entry for each language a page can be read in, the default one first. Empty when there is only one. */
export function pageAlternates(
  { canonicalPath, languages = [] }: Pick<SeoMetadata, "canonicalPath" | "languages">, settings: { defaultLocale: string; languages: string[] }
) {
  const readable = settings.languages.filter((language) => languages.includes(language));
  const original = absolute(canonicalPath, canonicalOrigin);
  return readable.length ? [
    { language: settings.defaultLocale, url: original },
    ...readable.map((language) => ({ language, url: absolute(localPath(canonicalPath, language), canonicalOrigin) })),
    { language: "x-default", url: original }
  ] : [];
}

export type ResolvedSeo = {
  title: string;
  description: string;
  canonical: string;
  image?: string;
  ogTitle: string;
  ogDescription: string;
  type: "website" | "article";
  robots: string;
  keywords?: string;
  favicon?: string;
  twitter: string;
  locale: string;
  siteName: string;
  /** Serialized (escaped) JSON-LD `@graph` payload for a <script type="application/ld+json">. */
  jsonLd: string;
};

/**
 * Resolves a route's `SeoMetadata` (page-specific) together with the
 * sitewide `SiteSettings` (from `@three-acts/sdk/content`, via
 * `src/content/loaders.ts`'s `loadSiteSettings`) into the concrete values the
 * layout renders: title (through the site's title template), description,
 * canonical, robots, favicon, Twitter handle, locale, Open Graph/Twitter
 * image, and JSON-LD structured data (Organization + WebSite, the site's own
 * sitewide `schemaMarkup`, plus a per-page WebPage/Article — or whatever
 * `seo.structuredData` supplies).
 *
 * `siteSettings.allowIndexing === false` forces `noindex,nofollow`
 * everywhere, regardless of the page's own `seo.noindex`.
 *
 * Structured data doubles as AEO (answer-engine optimization): AI search
 * crawlers read JSON-LD to understand and cite pages.
 */
export function resolveSeo(seo: SeoMetadata, siteSettings: SiteSettings & { defaultLocale?: string }): ResolvedSeo {
  const { locale } = siteSettings;
  // A page that hasn't been translated still reads in the original language.
  const inLanguage = !siteLanguage || (seo.translated ?? seo.languages)?.includes(siteLanguage) ? locale : siteSettings.defaultLocale ?? locale;
  const siteName = siteSettings.siteName || site.name;
  const description = seo.description || siteSettings.defaultMetaDescription || site.description;
  const defaultImage = mediaUrl(siteSettings.defaultOgImage?.src);
  const favicon = mediaUrl(siteSettings.favicon?.src);
  const twitter = siteSettings.twitterHandle || site.twitter;
  const type = seo.type ?? "website";

  const canonical = indexedUrl(seo.canonicalPath, seo.languages);
  const record = journalImageRecord(seo.journalImage);
  const image = (record ? projectMediaUrl(record, seo.image) : mediaUrl(seo.image)) ?? defaultImage;
  const title = applyTitleTemplate(siteSettings.titleTemplate, seo.title);
  const ogTitle = seo.ogTitle || title;
  const ogDescription = seo.ogDescription || description;

  const noindex = Boolean(seo.noindex) || siteSettings.allowIndexing === false;
  const robots = noindex ? "noindex,nofollow" : "index,follow";

  // Generic per-page node (WebPage, or Article when no more specific entity is
  // supplied). When `seo.structuredData` provides a primary entity of its own
  // (e.g. a blog post's BlogPosting), merge these shared fields into it
  // instead of also emitting this node — otherwise a blog post ends up with
  // both an `Article` and a `BlogPosting` describing the same URL.
  const primaryEntity: Record<string, unknown> = {
    "@type": type === "article" ? "Article" : "WebPage",
    name: seo.title,
    headline: seo.title,
    description,
    url: canonical,
    inLanguage,
    isPartOf: { "@type": "WebSite", name: siteName, url: canonicalOrigin }
  };

  const structuredData: Record<string, unknown>[] = [
    {
      "@type": "Organization",
      name: siteName,
      url: canonicalOrigin,
      logo: defaultImage
    },
    {
      "@type": "WebSite",
      inLanguage,
      name: siteName,
      url: canonicalOrigin,
      description: siteSettings.defaultMetaDescription || site.description
    },
    // Sitewide schema markup (site-settings' own `schemaMarkup` field) merges
    // into every page's graph — e.g. an Organization/LocalBusiness node with
    // richer fields than the two generic ones above.
    ...asObjectArray(siteSettings.schemaMarkup).map(entry =>
      entry["@type"] === "WebSite" ? { ...entry, inLanguage } : entry)
  ];

  if (seo.structuredData) {
    const extra = Array.isArray(seo.structuredData) ? seo.structuredData : [seo.structuredData];
    structuredData.push(...extra.map((entry, index) => {
      const page = index === 0 ? { ...primaryEntity, ...entry, inLanguage } : entry;
      return page["@type"] === "WebSite" ? { ...page, inLanguage } : page;
    }));
  } else {
    structuredData.push(primaryEntity);
  }

  return {
    title,
    description,
    canonical,
    image,
    ogTitle,
    ogDescription,
    type,
    robots,
    keywords: seo.keywords?.length ? seo.keywords.join(", ") : undefined,
    favicon,
    twitter,
    locale,
    siteName,
    jsonLd: escapeJsonLd({ "@context": "https://schema.org", "@graph": structuredData }, seo.journalImage)
  };
}
