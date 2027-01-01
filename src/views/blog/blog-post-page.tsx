import type { Article, ArticleCategory, Author } from "@three-acts/sdk/content";
import type { Product } from "@three-acts/sdk/commerce";
import { articleMetaLine } from "../../components/blog/article-meta-line";
import { AuthorCard } from "../../components/blog/author-card";
import { Byline } from "../../components/blog/byline";
import { PiecesMentioned } from "../../components/blog/pieces-mentioned";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { Badge } from "../../components/ui/badge";
import { Breadcrumb, type BreadcrumbItem } from "../../components/ui/breadcrumb";
import { Card } from "../../components/ui/card";
import { Image } from "../../components/ui/image";
import { Prose } from "../../components/ui/prose";
import { Typography } from "../../components/ui/typography";
import { journalImageRecord } from "../../content/journal";
import { mediaUrl, projectMediaUrl } from "../../lib/media";
import { pagePath } from "../../content/routable";
import text from "../../text/journal.json";

type BlogPostPageProps = {
  article: Article;
  author?: Author;
  category?: ArticleCategory;
  /** Every journal category, for related-article meta lines. */
  categories: ArticleCategory[];
  /** `relatedArticles(article, all, 3)` — same category first, then tag overlap. */
  related: Article[];
  /** Products referenced by the article body's `/shop/<slug>` links, already resolved and capped at 3. */
  shopProducts: Product[];
};

/**
 * `/blog/:slug`: breadcrumb, header (category badge, title, excerpt lede,
 * byline row), cover image, prose body, tags, an author module, a "Pieces
 * mentioned" strip (omitted when the body links no products), and "Keep
 * reading".
 */
export function BlogPostPage({ article, author, category, categories, related, shopProducts }: BlogPostPageProps) {
  const cover = article.coverImage;
  const record = journalImageRecord(cover);
  const hasCover = record ? projectMediaUrl(record, cover?.src) : mediaUrl(cover?.src);
  const breadcrumbItems: BreadcrumbItem[] = [{ label: text.breadcrumb, href: "/blog" }];
  if (category) {
    breadcrumbItems.push({ label: category.name, href: pagePath("/blog/category", category.slug) });
  }
  breadcrumbItems.push({ label: article.title });

  return (
    <>
      <article className="pb-5xl pt-5xl desktop:pb-6xl desktop:pt-6xl">
        <Section.Container className="max-w-article">
          <Breadcrumb.Root items={breadcrumbItems} className="mb-2xl" />
          <header className="flex flex-col gap-xl">
            {category && <Badge.Root variant="outline" className="self-start">{category.name}</Badge.Root>}
            <Typography.Display as="h1" className="max-w-article">
              {article.title}
            </Typography.Display>
            <Typography.Lede className="max-w-none">{article.excerpt}</Typography.Lede>
            <Byline author={author} publishedAt={article.publishedAt} readingTime={article.readingTime} avatarSize="md" />
          </header>
        </Section.Container>

        {cover && hasCover && (
          <Section.Container className="mt-4xl desktop:mt-5xl">
            <span className="block aspect-hero w-full overflow-hidden bg-block">
              <Image
                projectRecord={record}
                src={cover.src}
                alt={cover.alt || article.title}
                width={cover.width ?? 1318}
                height={cover.height ?? 608}
                loading="eager"
                className="size-full object-cover"
              />
            </span>
          </Section.Container>
        )}

        <Section.Container className="mt-4xl max-w-article desktop:mt-5xl">
          <Prose.Root body={article.body} />
          {article.tags.length > 0 && (
            <ul className="mt-3xl flex flex-wrap gap-xs">
              {article.tags.map((tag) => (
                <li key={tag}>
                  <Badge.Root variant="outline">{tag}</Badge.Root>
                </li>
              ))}
            </ul>
          )}
        </Section.Container>
      </article>

      {author && (
        <Section.Container className="max-w-article pb-5xl desktop:pb-6xl">
          <AuthorCard.Root author={author} />
        </Section.Container>
      )}

      {shopProducts.length > 0 && (
        <Section.Root className="border-t border-line-strong">
          <Section.Container>
            <PiecesMentioned products={shopProducts} />
          </Section.Container>
        </Section.Root>
      )}

      {related.length > 0 && (
        <Section.Root>
          <Section.Container>
            <Section.Header eyebrow={text.article.relatedEyebrow} title={text.article.relatedTitle} />
            <Grid.Root cols={3}>
              {related.map((relatedArticle) => (
                <Card.Article
                  key={relatedArticle.slug}
                  title={relatedArticle.title}
                  href={pagePath("/blog", relatedArticle.slug)}
                  image={relatedArticle.coverImage}
                  meta={articleMetaLine(relatedArticle, categories)}
                />
              ))}
            </Grid.Root>
          </Section.Container>
        </Section.Root>
      )}
    </>
  );
}
