import type { Author, Testimonial } from "@three-acts/sdk/content";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { Avatar } from "../../components/ui/avatar";
import { Button } from "../../components/ui/button";
import { Card } from "../../components/ui/card";
import { Tile } from "../../components/ui/tile";
import { Typography } from "../../components/ui/typography";

type AboutPageProps = {
  authors: Author[];
  testimonials: Testimonial[];
};

const STORY = [
  "We built Three Acts after the same brief showed up for the fourth time: a marketing site, somewhere non-technical for an editor to make changes, and no budget to rebuild the plumbing from scratch each time. Three Acts is that shape, built once and left open to configure rather than rewrite.",
  "The public site renders to static HTML by default. React only ships where a page actually needs it — cart, checkout, sign-in, a form — as an isolated island, not a framework wrapped around every route.",
  "Every collection, field and constraint is declared once in the collection registry. The editor, the API's validation and the generated Postgres schema all read the same file, so the three never drift apart.",
  "Neither the public site nor the editorial app ever holds a database credential or a payment key. Every write and every auth call goes through the API app — the one place secrets live, and the one place to audit.",
  "A client fork edits the registry, the seed data, the shop config and the theme tokens — not the plumbing underneath. Swap the backend, keep the site."
];

const VALUE_TILES = [
  { mark: "01", title: "Static-first", description: "Every route pre-renders to HTML; islands hydrate only what needs to be interactive." },
  { mark: "02", title: "One registry", description: "Collections, fields and constraints declared once, shared by the editor, the API and the schema." },
  { mark: "03", title: "Swap the backend", description: "File-backed storage today, Postgres or Supabase tomorrow — the same interface either way." },
  { mark: "04", title: "Everything through the API", description: "Every browser write and every auth call goes through one app. No app holds a provider credential." },
  { mark: "05", title: "Fork in an afternoon", description: "Rename the brand, edit the registry, swap the seed data — the plumbing stays put." },
  { mark: "06", title: "Wireframe design system", description: "Black, white and one gray. Hierarchy comes from size and space, not colour." }
];

const PROCESS_STEPS = [
  { number: "01", title: "Fork", description: "Create a repo from the GitHub template. Update the brand in site.ts and the design tokens in theme.css." },
  { number: "02", title: "Connect a workspace", description: "Set the workspace slug and API origin for the client site." },
  { number: "03", title: "Seed and design", description: "Replace the example seed data, swap in the client's real copy and imagery, and adjust the theme tokens to the client's brand." },
  { number: "04", title: "Connect media", description: "Use the Cloudflare delivery origin and upload the client’s media through the CMS." },
  { number: "05", title: "Deploy", description: "Deploy the site and give its workspace a deploy hook for publishing." }
];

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
            eyebrow="About"
            title="A website template with a shared CMS"
            lede="Three Acts connects a static Astro site to its client workspace in the shared CMS."
          />
          <div className="grid gap-x-gap gap-y-gap-y desktop:grid-cols-story">
            <div className="flex flex-col gap-2xl">
              <Typography.Eyebrow>The short version</Typography.Eyebrow>
              <div className="flex max-w-measure flex-col gap-xl">
                {STORY.map((paragraph, index) => (
                  <p key={index} className="text-body text-ink">
                    {paragraph}
                  </p>
                ))}
              </div>
            </div>
            <Grid.Root cols={3} className="min-landscape:grid-cols-3">
              {VALUE_TILES.map((tile) => (
                <Tile.Root key={tile.mark} mark={tile.mark} title={tile.title} description={tile.description} />
              ))}
            </Grid.Root>
          </div>
        </Section.Container>
      </Section.Root>

      <Section.Root>
        <Section.Container>
          <Section.Header eyebrow="Process" title="How a client site ships" />
          <div>
            {PROCESS_STEPS.map((step) => (
              <div key={step.number} className="grid gap-x-md gap-y-xs border-t border-line-strong py-2xl min-landscape:grid-cols-step">
                <span className="text-h2 font-normal text-ink">{step.number}</span>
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
            <Typography.Title className="mb-3xl text-surface">The team</Typography.Title>
            <div className="grid gap-x-gap gap-y-gap-y min-landscape:grid-cols-label-grid">
              <div className="flex items-baseline gap-xs">
                <h3 className="text-h3 font-medium text-surface">Team</h3>
                <span className="text-small text-surface">({authors.length})</span>
              </div>
              <div className="grid grid-cols-1 gap-x-gap gap-y-gap-y min-landscape:grid-cols-2 tablet:grid-cols-3">
                {authors.map((author) => (
                  <a
                    key={author.slug}
                    href={`/authors/${author.slug}`}
                    className="focus-ring group flex flex-col items-center gap-sm border border-surface rounded-card bg-surface p-xl text-center"
                  >
                    <Avatar.Root name={author.name} portrait={author.avatar} size="lg" />
                    <span className="flex flex-col gap-2xs">
                      <span className="text-body font-medium text-ink group-hover:underline">{author.name}</span>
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
            <Section.Header align="center" eyebrow="Agencies" title="What agencies say" />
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
                />
              ))}
            </Grid.Root>
          </Section.Container>
        </Section.Root>
      )}

      <Section.Root className="pt-0">
        <Section.Container>
          <div className="flex flex-col gap-xl border border-line rounded-card p-2xl min-landscape:flex-row min-landscape:items-center min-landscape:justify-between">
            <Typography.Title as="h2">Talk to us about an agency licence</Typography.Title>
            <Button.Link href="/agencies" icon="arrow">
              See agency licensing
            </Button.Link>
          </div>
        </Section.Container>
      </Section.Root>
    </>
  );
}
