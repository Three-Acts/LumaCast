import type { Article, ArticleCategory, Author } from "@three-acts/sdk/content";
import { articleMetaLine } from "../../components/blog/article-meta-line";
import { authorSocialLinks } from "../../components/blog/author-card";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { Avatar } from "../../components/ui/avatar";
import { Breadcrumb } from "../../components/ui/breadcrumb";
import { Card } from "../../components/ui/card";
import { EmptyState } from "../../components/ui/empty-state";
import { Typography } from "../../components/ui/typography";
import { pagePath } from "../../content/routable";
import { fill } from "../../lib/text";
import text from "../../text/journal.json";

type AuthorPageProps = {
  author: Author;
  /** Already filtered to this author, newest first (`loadArticles()` sorts that way). */
  articles: Article[];
  categories: ArticleCategory[];
};

/** `/authors/:slug`: breadcrumb, a bordered profile module (avatar, name, role, bio, links), then a grid of the author's articles, newest first. */
export function AuthorPage({ author, articles, categories }: AuthorPageProps) {
  const links = authorSocialLinks(author);

  return (
    <Section.Root>
      <Section.Container className="max-w-article">
        <Breadcrumb.Root items={[{ label: text.breadcrumb, href: "/blog" }, { label: author.name }]} className="mb-2xl" />
        <div className="flex flex-col gap-xl border border-line-strong rounded-card bg-surface p-xl min-landscape:flex-row min-landscape:items-start min-landscape:gap-2xl desktop:p-2xl">
          <Avatar.Root name={author.name} portrait={author.avatar} size="lg" />
          <div className="flex flex-col gap-sm">
            <Typography.Title as="h1">{author.name}</Typography.Title>
            {author.role && <p className="text-small uppercase tracking-eyebrow text-ink">{author.role}</p>}
            {author.bio && <p className="text-body text-ink">{author.bio}</p>}
            {links.length > 0 && (
              <ul className="mt-2xs flex flex-wrap gap-md">
                {links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="link-text text-small text-ink"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </Section.Container>

      <Section.Container className="mt-4xl desktop:mt-5xl">
        <Section.Header title={fill(text.author.articlesTitle, { author: author.name })} />
        {articles.length > 0 ? (
          <Grid.Root cols={3}>
            {articles.map((article) => (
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
          <EmptyState.Root title={text.emptyTitle} description={fill(text.author.emptyDescription, { author: author.name })} />
        )}
      </Section.Container>
    </Section.Root>
  );
}
