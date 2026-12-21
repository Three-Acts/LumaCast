import type { Faq } from "@three-acts/sdk/content";
import { Section } from "../layout/section";
import { Button } from "../ui/button";
import { Prose } from "../ui/prose";

type FaqTeaserSectionProps = {
  /** Already selected by the caller — general/shipping FAQs, up to 4. */
  faqs: Faq[];
};

/** A short FAQ accordion (native `<details>`, no JS) with a link through to the full `/faq` page. */
export function FaqTeaserSection({ faqs }: FaqTeaserSectionProps) {
  if (faqs.length === 0) {
    return null;
  }

  return (
    <Section.Root>
      <Section.Container className="max-w-article">
        <Section.Header
          align="center"
          eyebrow="Good to know"
          title="Common questions"
          action={
            <Button.Link href="/faq" variant="ghost" icon="arrow">
              See all FAQs
            </Button.Link>
          }
        />
        <div className="flex flex-col border-t border-line">
          {faqs.map((faq) => (
            <details key={faq.id} className="group border-b border-line py-lg">
              <summary className="focus-ring flex cursor-pointer list-none items-center justify-between gap-md text-body font-medium text-ink [&::-webkit-details-marker]:hidden">
                {faq.question}
                <span aria-hidden="true" className="shrink-0 text-h3 leading-none text-ink">
                  +
                </span>
              </summary>
              <div className="mt-md">
                <Prose.Root body={faq.answer} />
              </div>
            </details>
          ))}
        </div>
      </Section.Container>
    </Section.Root>
  );
}
