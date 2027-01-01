import type { Article, ArticleCategory, Author } from "@three-acts/sdk/content";
import { cn } from "../../lib/class-names";
import { articleMetaLine } from "../../components/blog/article-meta-line";
import { Byline } from "../../components/blog/byline";
import { CategoryNav } from "../../components/blog/category-nav";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Image } from "../../components/ui/image";
import { Typography } from "../../components/ui/typography";
import { journalImageRecord } from "../../content/journal";
import { mediaUrl, projectMediaUrl } from "../../lib/media";
import { pagePath } from "../../content/routable";
import { localPath } from "../../lib/locale";
import text from "../../text/journal.json";

type BlogIndexPageProps = {
  articles: Article[];
  categories: ArticleCategory[];
  authors: Author[];
};

function countByCategory(articles: readonly Article[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const article of articles) {
    counts[article.categorySlug] = (counts[article.categorySlug] ?? 0) + 1;
  }
  return counts;
}

type LeadArticleProps = {
  article: Article;
  author?: Author;
  categories: ArticleCategory[];
  className?: string;
};

/** The lead card at the top of the journal: a 2-column black-bordered module, `aspect-card` cover left, meta/title/excerpt/byline right. */
function LeadArticle({ article, author, categories, className }: LeadArticleProps) {
  const cover = article.coverImage;
  const record = journalImageRecord(cover);
  const hasCover = Boolean(record ? projectMediaUrl(record, cover?.src) : mediaUrl(cover?.src));

  return (
    <article className={cn("relative grid border border-line-strong rounded-card bg-surface hover:frame active:frame", hasCover && "min-landscape:grid-cols-2", className)}>
      {cover && hasCover && (
        <span className="block aspect-card w-full overflow-hidden bg-block">
          <Image
            projectRecord={record}
            src={cover.src}
            alt={cover.alt || article.title}
            width={cover.width ?? 800}
            height={cover.height ?? 1000}
            loading="eager"
            className="size-full object-cover"
          />
        </span>
      )}
      <div className="flex flex-col justify-center gap-md p-xl desktop:p-2xl">
        <span className="text-small text-ink">{articleMetaLine(article, categories)}</span>
        <Typography.Title as="h2">
          {/* The link reaches over the whole card, and the author's stays above it. */}
          <a href={localPath(pagePath("/blog", article.slug))} className="focus-ring block after:absolute after:inset-0">{article.title}</a>
        </Typography.Title>
        <p className="text-body text-ink">{article.excerpt}</p>
        <Byline author={author} className="[&_a]:relative" />
      </div>
    </article>
  );
}

/**
 * `/blog`: a section header ("Journal" → "Notes from the team" → lede), the
 * category filter strip, an editorial lead module (first `featured` article,
 * else the newest), and a 3-up grid of the rest, newest first
 * (`loadArticles()` already sorts that way — see `@three-acts/sdk/content`'s
 * `sortArticles`).
 */
export function BlogIndexPage({ articles, categories, authors }: BlogIndexPageProps) {
  const authorMap = new Map(authors.map((author) => [author.slug, author]));
  const counts = countByCategory(articles);
  const featured = articles.find((article) => article.featured) ?? articles[0];
  const rest = featured ? articles.filter((article) => article.slug !== featured.slug) : articles;

  return (
    <Section.Root>
      <Section.Container>
        <Section.Header
          eyebrow={text.eyebrow}
          title={text.title}
          titleAs="h1"
          lede={import.meta.env?.JOURNAL_SOURCE_SITE ? undefined : text.lede}
        />
        <CategoryNav categories={categories} counts={counts} totalCount={articles.length} className="mb-4xl desktop:mb-5xl" />

        {featured && (
          <LeadArticle
            article={featured}
            author={authorMap.get(featured.authorSlug)}
            categories={categories}
            className="mb-4xl desktop:mb-5xl"
          />
        )}

        {rest.length > 0 ? (
          <Grid.Root cols={3}>
            {rest.map((article) => (
              <Card.Article
                key={article.slug}
                title={article.title}
                href={pagePath("/blog", article.slug)}
                image={article.coverImage}
                meta={articleMetaLine(article, categories)}
              />
            ))}
          </Grid.Root>
        ) : (
          !featured && <EmptyState.Root title={text.emptyTitle} description={text.emptyDescription} />
        )}
      </Section.Container>
    </Section.Root>
  );
}
