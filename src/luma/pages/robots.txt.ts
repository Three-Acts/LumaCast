import { site } from "../../site";
import { indexPages } from "../indexing";
export async function GET() {
  return new Response(
    "User-agent: *\n" +
      ((await indexPages()).length ? "Allow: /\nSitemap: " + site.url + "/sitemap.xml" : "Disallow: /") +
      "\n",
  );
}
