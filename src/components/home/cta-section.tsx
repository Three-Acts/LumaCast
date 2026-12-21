import { siteCapabilities } from "../../site-capabilities";
import { Button } from "../ui/button";
import { Section } from "../layout/section";

/**
 * The closing full-bleed black CTA band: a centred display line and one
 * inverse button through to the shop. `py-band` is a fixed, non-responsive
 * measurement per the reference — deliberately not `Section.Root` (whose
 * `py-section` rhythm would otherwise win on landscape+ viewports).
 */
export function CtaSection() {
  return (
    <section className="bg-ink py-band text-surface">
      <Section.Container className="text-center">
        <p className="mx-auto max-w-measure text-display font-normal text-surface">
          Build your next client site on Three Acts.
        </p>
        <div className="mt-2xl">
          <Button.Link href={siteCapabilities.commerce ? "/shop" : "/contact"} variant="inverse" size="lg">
            {siteCapabilities.commerce ? "Shop the template" : "Get in touch"}
          </Button.Link>
        </div>
      </Section.Container>
    </section>
  );
}
