import type { APIRoute } from "astro";
import { loadSiteSettings } from "../content/loaders";
import { withSiteOffset } from "../lib/format";
import { indexedUrl, pageAlternates } from "../lib/seo";
import { getSitemapPages } from "../page-meta";

/** Escape the five XML-reserved characters so a `<loc>` can't break the document. */
function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

/** Static-file endpoint: written to `dist/sitemap.xml` at build time. It lists every language each page can be read in. */
export const GET: APIRoute = async () => {
  const [pages, settings] = await Promise.all([getSitemapPages(), loadSiteSettings()]);

  // Astro skips writing static endpoints with no response body.
  if (pages.length === 0) return new Response(null, { status: 404 });

  const sitemap = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...pages.flatMap((page) => [...new Set([
      indexedUrl(page.seo.canonicalPath), ...pageAlternates(page.seo, settings).map(({ url }) => url)
    ])].map((loc) => {
      const parts = [`    <loc>${escapeXml(loc)}</loc>`];
      if (page.seo.lastmod) {
        const lastmod = new Date(page.seo.lastmod);
        // An invalid timestamp would otherwise throw at build time; skip
        // `lastmod` for that page rather than failing the whole sitemap.
        if (!Number.isNaN(lastmod.getTime())) {
          parts.push(`    <lastmod>${withSiteOffset(lastmod.toISOString())}</lastmod>`);
        }
      }
      if (page.changefreq) {
        parts.push(`    <changefreq>${page.changefreq}</changefreq>`);
      }
      if (typeof page.priority === "number") {
        parts.push(`    <priority>${page.priority.toFixed(1)}</priority>`);
      }
      return `  <url>\n${parts.join("\n")}\n  </url>`;
    })),
    "</urlset>"
  ].join("\n");

  return new Response(sitemap, { headers: { "Content-Type": "application/xml" } });
};
