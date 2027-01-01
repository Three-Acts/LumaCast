export type SeoMetadata = {
  /** Only staticPageMeta owns editable search defaults for a rendered path. */
  pageDefaults?: { path: string; title: string; description: string };
  title: string;
  description: string;
  canonicalPath: string;
  /** The other languages this page can be read in. Search engines are only sent to these. */
  languages?: readonly string[];
  /** The other languages its words are written in, when that differs: a page can be translated and still name another address as the one to index. */
  translated?: readonly string[];
  /** Cloudflare OG/Twitter image URL. Falls back to the site settings image. */
  image?: string;
  /** Original mapped image for verifying a project journal's cover or portrait. */
  journalImage?: import("@three-acts/sdk/content").ImageRef;
  /** Falls back to `title` (after the site's title template is applied). */
  ogTitle?: string;
  /** Falls back to `description`. */
  ogDescription?: string;
  type?: "website" | "article";
  /** Emit `noindex,nofollow` for this route, regardless of the site's `allowIndexing`. */
  noindex?: boolean;
  keywords?: string[];
  /** ISO timestamp for sitemap `<lastmod>`. */
  lastmod?: string;
  /** Extra JSON-LD graph node(s) merged into the page structured data. */
  structuredData?: Record<string, unknown> | Record<string, unknown>[];
};

export type PageMeta = {
  path: string;
  includeInSitemap: boolean;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: number;
  seo: SeoMetadata;
};
