import type { HTMLAttributes } from "react";
import type { ArticleCategory } from "@three-acts/sdk/content";
import { cn } from "../../lib/class-names";
import { pagePath } from "../../content/routable";
import { localPath } from "../../lib/locale";
import text from "../../text/journal.json";

type CategoryNavProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  className?: string;
  categories: readonly ArticleCategory[];
  /** Article count per category slug, e.g. from counting `loadArticles()` by `categorySlug`. Missing entries render as 0. */
  counts: Record<string, number>;
  /** Count shown on the "All" pill — usually `articles.length`. */
  totalCount: number;
  /** The current category's slug on `/blog/category/:slug`; omit on `/blog` itself so "All" is the active pill. */
  activeSlug?: string;
};

const LINK_CLASS = "link-plain link-choice text-body text-ink";

/** Horizontal strip of journal category text links with counts. The one on show stays filled. */
export function CategoryNav({ categories, counts, totalCount, activeSlug, className, ...props }: CategoryNavProps) {
  return (
    <nav aria-label={text.categoryNavigation} className={cn("flex flex-wrap items-center gap-x-xl gap-y-sm", className)} {...props}>
      <a href={localPath("/blog")} aria-current={activeSlug ? undefined : "page"} className={LINK_CLASS}>
        {text.allCategories} <span className="text-small">({totalCount})</span>
      </a>
      {categories.map((category) => {
        const active = category.slug === activeSlug;
        return (
          <a
            key={category.slug}
            href={localPath(pagePath("/blog/category", category.slug))}
            aria-current={active ? "page" : undefined}
            className={LINK_CLASS}
          >
            {category.name} <span className="text-small">({counts[category.slug] ?? 0})</span>
          </a>
        );
      })}
    </nav>
  );
}

export type { CategoryNavProps };
