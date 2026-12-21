import { parseArticleBody, type ArticleInline } from "@three-acts/sdk/content";

const SHOP_LINK_PATTERN = /^\/shop\/(?!category\/)([a-zA-Z0-9-]+)/;

function collectHrefs(nodes: readonly ArticleInline[], hrefs: string[]) {
  for (const node of nodes) {
    if (node.type === "link") hrefs.push(node.href);
    if ("children" in node) collectHrefs(node.children, hrefs);
  }
}

/**
 * Extracts, de-duplicated and in order of first appearance, every product
 * slug an article body links to as `/shop/<slug>` — the links `Prose`
 * renders, whether written as a bare path or as `[text](/shop/<slug>)`.
 * `/shop/category/*` links are excluded since they name a category, not a
 * product, and paths inside code or escaped text are not links.
 */
export function extractShopSlugs(body: string): string[] {
  const hrefs: string[] = [];
  for (const block of parseArticleBody(body)) {
    if (block.type === "ul" || block.type === "ol") block.items.forEach((item) => collectHrefs(item, hrefs));
    else if (block.type === "quote") block.paragraphs.forEach((paragraph) => collectHrefs(paragraph, hrefs));
    else collectHrefs(block.children, hrefs);
  }

  const seen = new Set<string>();
  const slugs: string[] = [];
  for (const href of hrefs) {
    const slug = SHOP_LINK_PATTERN.exec(href)?.[1];
    if (slug && !seen.has(slug)) {
      seen.add(slug);
      slugs.push(slug);
    }
  }
  return slugs;
}
