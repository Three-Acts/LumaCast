import type { APIRoute } from "astro";
import { getSitemapPages } from "../page-meta";
import { site } from "../site";

/** Crawl access lets search engines read the indexing directives in the generated HTML. */
export const GET: APIRoute = async () => {
  const pages = await getSitemapPages();
  const rules = ["User-agent: *", "Allow: /"];

  if (pages.length) rules.push("", `Sitemap: ${new URL("/sitemap.xml", site.url).toString()}`);

  return new Response(`${rules.join("\n")}\n`, { headers: { "Content-Type": "text/plain" } });
};
