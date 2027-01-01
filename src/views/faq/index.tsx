import type { Faq } from "@three-acts/sdk/content";
import { Section } from "../../components/layout/section";
import { Button } from "../../components/ui/button";
import { Disclosure } from "../../components/ui/disclosure";
import { Prose } from "../../components/ui/prose";
import { Typography } from "../../components/ui/typography";
import { languageName, siteLanguage } from "../../lib/locale";
import text from "../../text/faq.json";
import { FAQ_TOPICS, topicAnchor } from "./topics";

type FaqPageProps = {
  faqs: Faq[];
  /** The language of a question that has not been translated. */
  defaultLocale: string;
  previewId?: string;
};

/**
 * The `/faq` route: a sticky topic nav left, one `<details>`-accordion
 * section per topic (registry order, skipping any topic with no live
 * questions, first question in each topic open by default) right, and a
 * contact CTA row at the end.
 */
export function FaqPage({ faqs, defaultLocale, previewId }: FaqPageProps) {
  const groups = FAQ_TOPICS.map((topic) => ({
    ...topic,
    faqs: faqs.filter((faq) => faq.topic === topic.value).sort((a, b) => a.sortOrder - b.sortOrder)
  })).filter((group) => group.faqs.length > 0);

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
          {!groups.length && <p className="text-body text-ink">{text.empty}</p>}
          <div className={groups.length > 1 ? "grid gap-x-gap gap-y-gap-y min-landscape:grid-cols-aside" : "max-w-article"}>
            {groups.length > 1 && (
              <nav aria-label={text.topicNavigation} className="flex flex-row flex-wrap gap-x-xl gap-y-sm min-landscape:sticky min-landscape:top-7xl min-landscape:h-fit min-landscape:flex-col min-landscape:flex-nowrap">
                {groups.map((group) => (
                  <a
                    key={group.value}
                    href={`#${topicAnchor(group.value)}`}
                    className="link-plain w-fit text-body text-ink"
                  >
                    {group.label}
                  </a>
                ))}
              </nav>
            )}

            <div className="flex flex-col gap-5xl">
              {groups.map((group) => (
                <div key={group.value}>
                  <h2 id={topicAnchor(group.value)} className="scroll-mt-6xl text-h3 font-medium text-ink">
                    {group.label}
                  </h2>
                  <div className="mt-xl">
                    {group.faqs.map((faq, index) => {
                      const original = siteLanguage && !faq.languages?.includes(siteLanguage) ? defaultLocale : undefined;
                      return (
                      <Disclosure
                        key={faq.id}
                        open={index === 0 || faq.id === previewId}
                        title={
                          <span>
                            {original && <span className="mb-xs block text-small font-normal">{languageName(original, [], siteLanguage)}</span>}
                            <span lang={original ?? (siteLanguage || undefined)} dir="auto">{faq.question}</span>
                          </span>
                        }
                      >
                        <div lang={original ?? (siteLanguage || undefined)} dir="auto">
                          <Prose.Root body={faq.answer} />
                        </div>
                      </Disclosure>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </Section.Container>
      </Section.Root>

      <Section.Root className="pt-0">
        <Section.Container>
          <div className="flex flex-col gap-xl border border-line rounded-card p-2xl min-landscape:flex-row min-landscape:items-center min-landscape:justify-between">
            <Typography.Title as="h2">{text.contactTitle}</Typography.Title>
            <Button.Link href="/contact" icon="arrow">
              {text.contactLink}
            </Button.Link>
          </div>
        </Section.Container>
      </Section.Root>
    </>
  );
}
