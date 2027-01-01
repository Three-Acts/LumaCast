import type { CmsRecord } from "@three-acts/sdk/cms";
import {
  sortArticleCategories, sortArticles, toArticle, toArticleCategory, toAuthor,
  type ArticleCategory, type ImageRef, type PublishedContentClient
} from "@three-acts/sdk/content";
import type { FooterNavGroup } from "../site";
import { once } from "./loader-cache";
import { pagePath } from "./routable";

// The public models stay serializable. Never transfer URL authority via a slug or string.
const originals = new WeakMap<ImageRef, CmsRecord>();

export function journalImageRecord(image?: ImageRef) {
  return image && originals.get(image);
}

/**
 * Keep the footer's category links to categories that exist. A slot whose
 * category is gone takes another published one; a slot with none left goes.
 */
export function categoryFooter(
  groups: FooterNavGroup[], lists: Record<string, readonly { name: string; slug: string }[]>
): FooterNavGroup[] {
  return Object.entries(lists).reduce((result, [prefix, categories]) => {
    const published = new Map(categories.map((category) => [pagePath(prefix, category.slug), category.name]));
    return result.map((group) => {
      const spare = [...published].filter(([href]) => !group.links.some((link) => link.href === href));
      const links = group.links.flatMap((link) => {
        if (!link.href.startsWith(`${prefix}/`) || published.has(link.href)) return link;
        const [href, label] = spare.shift() ?? [];
        return href && label ? { label, href } : [];
      });
      return { ...group, links };
    }).filter((group) => group.links.length);
  }, groups);
}

/** Replace the template's category slots with published links from the chosen journal. */
export function journalFooter(groups: FooterNavGroup[], categories: ArticleCategory[]): FooterNavGroup[] {
  return groups.map((group) => {
    let next = 0;
    const links = group.links.flatMap((link) => {
      if (!link.href.startsWith("/blog/category/")) return link;
      const category = categories[next++];
      return category ? { label: category.name, href: pagePath("/blog/category", category.slug) } : [];
    });
    return { ...group, links };
  }).filter((group) => group.links.length);
}

/** Resolve all three collections against the same pinned source, including empty results. */
export function withProjectJournal(client: PublishedContentClient, source: string): PublishedContentClient {
  const journal = once(async () => {
    const [posts, writers, topics] = await Promise.all([
      client.listProjectRecords("articles", source),
      client.listProjectRecords("authors", source),
      client.listProjectRecords("article-categories", source)
    ]);
    const articles = posts.flatMap((record) => {
      const article = toArticle(record);
      if (article?.coverImage) originals.set(article.coverImage, record);
      return article ?? [];
    });
    const authors = writers.flatMap((record) => {
      const author = toAuthor(record);
      if (author?.avatar) originals.set(author.avatar, record);
      return author ?? [];
    });
    const categories = topics.flatMap((record) => toArticleCategory(record) ?? []);
    return { articles: sortArticles(articles), authors, categories: sortArticleCategories(categories) };
  });

  return {
    ...client,
    listArticles: async () => (await journal()).articles,
    getArticle: async (slug) => (await journal()).articles.find((article) => article.slug === slug) ?? null,
    listAuthors: async () => (await journal()).authors,
    listArticleCategories: async () => (await journal()).categories
  };
}
