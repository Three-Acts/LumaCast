import type { Faq } from "@three-acts/sdk/content";
import type { FaqLanguage } from "../../content/faq-languages";
import { Section } from "../../components/layout/section";
import { Button } from "../../components/ui/button";
import { Prose } from "../../components/ui/prose";
import { Typography } from "../../components/ui/typography";
import { FAQ_TOPICS, topicAnchor } from "./topics";

type FaqPageProps = {
  faqs: Faq[];
  previewId?: string;
  language?: string;
  links?: FaqLanguage[];
  translationTitle?: string;
};

/**
 * The `/faq` route: a sticky topic nav left, one `<details>`-accordion
 * section per topic (registry order, skipping any topic with no live
 * questions, first question in each topic open by default) right, and a
 * contact CTA row at the end.
 */
export function FaqPage({ faqs, previewId, language, links = [], translationTitle }: FaqPageProps) {
  const languageNames = new Intl.DisplayNames("en", { type: "language" });
  const groups = FAQ_TOPICS.map((topic) => ({
    ...topic,
    faqs: faqs.filter((faq) => faq.topic === topic.value).sort((a, b) => a.sortOrder - b.sortOrder)
  })).filter((group) => group.faqs.length > 0);

  return (
    <>
      <Section.Root>
        <Section.Container>
          {translationTitle ? (
            <Section.Header className="mb-xl desktop:mb-2xl" lang={language} title={translationTitle} />
          ) : (
            <Section.Header
              eyebrow="FAQ"
              title="Frequently asked questions"
              lede="Answers to what people ask before and after they fork Three Acts — orders, delivery, refunds, licensing and account questions, grouped by topic. Can't find it here? Reach out."
            />
          )}
          {links.length > 1 && (
            <nav aria-label="FAQ language" className="mb-2xl flex flex-wrap items-center gap-x-xl gap-y-sm text-body text-ink">
              {links.map(link => link.language === language ? (
                <span key={link.language} lang={link.language} aria-current="page" className="font-medium">{link.label}</span>
              ) : (
                <a key={link.language} href={link.path} hrefLang={link.language} lang={link.language}
                  className="focus-ring py-xs underline decoration-hairline underline-offset-md hover:no-underline">{link.label}</a>
              ))}
            </nav>
          )}
          {!groups.length && <p className="text-body text-ink">There are no questions here yet.</p>}
          <div className={groups.length > 1 ? "grid gap-x-gap gap-y-gap-y min-landscape:grid-cols-aside" : "max-w-article"}>
            {groups.length > 1 && (
              <nav aria-label="FAQ topics" className="flex flex-row flex-wrap gap-x-xl gap-y-sm min-landscape:sticky min-landscape:top-7xl min-landscape:h-fit min-landscape:flex-col min-landscape:flex-nowrap">
                {groups.map((group) => (
                  <a
                    key={group.value}
                    href={`#${topicAnchor(group.value)}`}
                    className="focus-ring w-fit text-body text-ink underline decoration-hairline underline-offset-md hover:no-underline"
                  >
                    {group.label}
                  </a>
                ))}
              </nav>
            )}

            <div className="flex flex-col gap-5xl">
              {groups.map((group) => (
                <div key={group.value}>
                  <h3 id={topicAnchor(group.value)} className="scroll-mt-6xl text-h3 font-medium text-ink">
                    {group.label}
                  </h3>
                  <div className="mt-xl">
                    {group.faqs.map((faq, index) => (
                      <details key={faq.id} open={index === 0 || faq.id === previewId} className="group border-t border-line-strong py-lg">
                        <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-md text-body font-medium text-ink [&::-webkit-details-marker]:hidden">
                          <span>
                            {faq.language && faq.language !== language && (
                              <span className="mb-xs block text-small font-normal">
                                {`Shown in ${languageNames.of(new Intl.Locale(faq.language).baseName)}`}
                              </span>
                            )}
                            <span lang={faq.language} dir="auto">{faq.question}</span>
                          </span>
                          <span
                            aria-hidden="true"
                            className="shrink-0 text-h3 leading-none text-ink transition-transform group-open:rotate-45"
                          >
                            +
                          </span>
                        </summary>
                        <div className="mt-md" lang={faq.language} dir="auto">
                          <Prose.Root body={faq.answer} />
                        </div>
                      </details>
                    ))}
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
            <Typography.Title as="h2">Still have a question?</Typography.Title>
            <Button.Link href="/contact" icon="arrow">
              Contact us
            </Button.Link>
          </div>
        </Section.Container>
      </Section.Root>
    </>
  );
}
