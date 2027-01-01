import type { APIRoute } from "astro";
import { loadSiteSettings } from "../content/loaders";
import { getSitemapPages } from "../page-meta";
import { site } from "../site";

/** Crawl access lets search engines read the indexing directives in the generated HTML. */
export const GET: APIRoute = async () => {
  const [pages, settings] = await Promise.all([getSitemapPages(), loadSiteSettings()]);
  const rules = ["User-agent: *", "Allow: /"];

  // Keep search access independent of model training. Ordinary crawlers
  // must still be able to fetch HTML to observe its noindex directive.
  if (settings.blockAiSearch) rules.push("", "User-agent: OAI-SearchBot", "User-agent: Claude-SearchBot", "Disallow: /");
  if (settings.blockAiTraining) rules.push("", "User-agent: GPTBot", "User-agent: ClaudeBot", "User-agent: Google-Extended", "Disallow: /");

  if (pages.length) rules.push("", `Sitemap: ${new URL("/sitemap.xml", site.url).toString()}`);

  return new Response(`${rules.join("\n")}\n`, { headers: { "Content-Type": "text/plain" } });
};
