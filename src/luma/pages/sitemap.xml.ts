import { indexPages } from "../indexing";
export async function GET() {
  const entries = await indexPages();
  if (!entries.length) return new Response(null, { status: 404 });
  const urls = [...new Set(entries.map((p) => p.url))].map(
    (url) => "<url><loc>" + url.replaceAll("&", "&amp;") + "</loc></url>",
  );
  return new Response(
    '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      urls.join("\n") +
      "</urlset>",
    { headers: { "Content-Type": "application/xml" } },
  );
}
