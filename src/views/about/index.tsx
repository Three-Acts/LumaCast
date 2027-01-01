import type { Author } from "@three-acts/sdk/content";
import type { TestimonialWithProduct } from "../home/select";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { Avatar } from "../../components/ui/avatar";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Tile } from "../../components/ui/tile";
import { Typography } from "../../components/ui/typography";
import { pagePath } from "../../content/routable";
import { twoDigits } from "../../lib/format";
import { localPath } from "../../lib/locale";
import text from "../../text/about.json";

type AboutPageProps = {
  authors: Author[];
  testimonials: TestimonialWithProduct[];
};

/**
 * The `/about` route: a two-column story + value-tile intro, the "how a
 * client site ships" process steps, a black "the team" band built from every
 * published author, a testimonials strip and a closing CTA row into
 * `/agencies`.
 */
export function AboutPage({ authors, testimonials }: AboutPageProps) {
  return (
    <>
      <Section.Root>
        <Section.Container>
          <Section.Header
            eyebrow={text.eyebrow}
            title={text.title}
            titleAs="h1"
            lede={text.lede}
          />
          <div className="grid gap-x-gap gap-y-gap-y desktop:grid-cols-story">
            <div className="flex flex-col gap-2xl">
              <Typography.Eyebrow>{text.storyTitle}</Typography.Eyebrow>
              <div className="flex max-w-measure flex-col gap-xl">
                {Object.entries(text.story).map(([key, paragraph]) => (
                  <p key={key} className="text-body text-ink">
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
            <Grid.Root cols={3} className="min-landscape:grid-cols-3">
              {Object.entries(text.values).map(([key, value], index) => (
                <Tile.Root key={key} mark={twoDigits(index + 1)} {...value} />
              ))}
            </Grid.Root>
          </div>
        </Section.Container>
      </Section.Root>

      <Section.Root>
        <Section.Container>
          <Section.Header eyebrow={text.processEyebrow} title={text.processTitle} />
          <div>
            {Object.entries(text.steps).map(([key, step], index) => (
              <div key={key} className="grid gap-x-md gap-y-xs border-t border-line-strong py-2xl min-landscape:grid-cols-step">
                <span className="text-h2 font-normal text-ink">{twoDigits(index + 1)}</span>
                <div className="flex flex-col gap-xs">
                  <h3 className="text-h3 font-medium text-ink">{step.title}</h3>
                  <p className="max-w-measure text-body text-ink">{step.description}</p>
                </div>
              </div>
            ))}
          </div>
        </Section.Container>
      </Section.Root>

      {authors.length > 0 && (
        <Section.Root className="bg-ink text-surface">
          <Section.Container>
            <Typography.Title className="mb-3xl text-surface">{text.teamTitle}</Typography.Title>
            <div className="grid gap-x-gap gap-y-gap-y min-landscape:grid-cols-label-grid">
              <div className="flex items-baseline gap-xs">
                <h3 className="text-h3 font-medium text-surface">{text.teamLabel}</h3>
                <span className="text-small text-surface">({authors.length})</span>
              </div>
              <div className="grid grid-cols-1 gap-x-gap gap-y-gap-y min-landscape:grid-cols-2 tablet:grid-cols-3">
                {authors.map((author) => (
                  <a
                    key={author.slug}
                    href={localPath(pagePath("/authors", author.slug))}
                    className="focus-ring flex flex-col items-center gap-sm border border-surface rounded-card bg-surface p-xl text-center hover:frame active:frame"
                  >
                    <Avatar.Root name={author.name} portrait={author.avatar} size="lg" />
                    <span className="flex flex-col gap-2xs">
                      <span className="text-body font-medium text-ink">{author.name}</span>
                      <span className="text-small text-ink">{author.role}</span>
                    </span>
                  </a>
                ))}
              </div>
            </div>
          </Section.Container>
        </Section.Root>
      )}

      {testimonials.length > 0 && (
        <Section.Root>
          <Section.Container>
            <Section.Header align="center" eyebrow={text.testimonialsEyebrow} title={text.testimonialsTitle} />
            <Grid.Root cols={testimonials.length >= 4 ? 4 : 3}>
              {testimonials.map((testimonial) => (
                <Card.Testimonial
                  key={testimonial.id}
                  quote={testimonial.quote}
                  customerName={testimonial.customerName}
                  customerTitle={testimonial.customerTitle}
                  company={testimonial.company}
                  avatar={testimonial.avatar}
                  rating={testimonial.rating}
                  product={testimonial.product}
                />
              ))}
            </Grid.Root>
          </Section.Container>
        </Section.Root>
      )}

      <Section.Root className="pt-0">
        <Section.Container>
          <div className="flex flex-col gap-xl border border-line-strong rounded-card p-2xl min-landscape:flex-row min-landscape:items-center min-landscape:justify-between">
            <Typography.Title as="h2">{text.agencyTitle}</Typography.Title>
            <Button.Link href="/agencies" icon="arrow">
              {text.agencyLink}
            </Button.Link>
          </div>
        </Section.Container>
      </Section.Root>
    </>
  );
}
