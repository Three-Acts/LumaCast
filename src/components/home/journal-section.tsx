import type { Article } from "@three-acts/sdk/content";
import { Section } from "../layout/section";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { Typography } from "../ui/typography";
import { pagePath } from "../../content/routable";
import { formatCount } from "../../lib/format";
import text from "../../text/home.json";
import journalText from "../../text/journal.json";

type JournalSectionProps = {
  /** Already selected/ordered by the caller — featured then latest, up to 3. */
  articles: Article[];
};

/** The black "From the journal" band: a label-grid split (label + count / 3-up inverse cards) and a bordered CTA row. */
export function JournalSection({ articles }: JournalSectionProps) {
  if (articles.length === 0) {
    return null;
  }

  return (
    <Section.Root className="bg-ink text-surface">
      <Section.Container>
        <Typography.Title className="mb-3xl text-surface">{text.journal.title}</Typography.Title>

        <div className="grid gap-x-gap gap-y-xl desktop:grid-cols-label-grid">
          <div className="flex items-baseline gap-xs">
            <h3 className="text-h3 font-medium text-surface">{text.journal.latest}</h3>
            <span className="text-small text-surface">({articles.length})</span>
          </div>
          <div className="grid grid-cols-1 gap-x-gap gap-y-gap-y min-landscape:grid-cols-3">
            {articles.map((article) => (
              <Card.Article
                key={article.slug}
                inverse
                title={article.title}
                href={pagePath("/blog", article.slug)}
                image={article.coverImage}
                meta={formatCount(journalText.readingTime, article.readingTime)}
              />
            ))}
          </div>
        </div>

        <div className="mt-3xl flex flex-col items-start gap-xl border border-line-strong rounded-card bg-surface p-xl min-landscape:flex-row min-landscape:items-center min-landscape:justify-between">
          <p className="text-h3 font-medium text-ink">{text.journal.callTitle}</p>
          <Button.Link href="/blog" variant="primary">
            {text.journal.link}
          </Button.Link>
        </div>
      </Section.Container>
    </Section.Root>
  );
}
