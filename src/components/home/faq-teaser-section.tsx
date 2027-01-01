import type { Faq } from "@three-acts/sdk/content";
import { Section } from "../layout/section";
import { Button } from "../ui/button";
import { Disclosure } from "../ui/disclosure";
import { Prose } from "../ui/prose";
import text from "../../text/home.json";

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
          eyebrow={text.faq.eyebrow}
          title={text.faq.title}
          action={
            <Button.Link href="/faq" variant="ghost" icon="arrow">
              {text.faq.link}
            </Button.Link>
          }
        />
        <div className="border-b border-line-strong">
          {faqs.map((faq) => (
            <Disclosure key={faq.id} title={faq.question}>
              <Prose.Root body={faq.answer} />
            </Disclosure>
          ))}
        </div>
      </Section.Container>
    </Section.Root>
  );
}
