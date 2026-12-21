import { siteCapabilities } from "../../site-capabilities";
import { Section } from "../layout/section";
import { Button } from "../ui/button";
import { Image } from "../ui/image";
import { Typography } from "../ui/typography";

type HeroSectionProps = {
  coverImage?: { src: string; alt: string };
};

/**
 * The home page's opening section — Relume "Header 1" with the AlterG
 * composition: a centred display headline + lede + one primary button, then
 * a full-width `aspect-hero` photo below, both inside the page container
 * (edge to edge of the viewport this is not — only full-bleed bands are).
 * Not wrapped in Section.Root — it owns its own `pt-6xl`/`pb-2xl` rhythm.
 */
export function HeroSection({ coverImage }: HeroSectionProps) {
  return (
    <div className="pb-2xl pt-6xl">
      <Section.Container>
        <div className="mx-auto max-w-measure text-center">
          <Typography.Display>The client website template that ships production-ready.</Typography.Display>
          <Typography.Lede className="mx-auto mt-xl max-w-narrow">
            {siteCapabilities.commerce
              ? "A static Astro site with a storefront, journal, forms and accounts. Connect it to your workspace in the shared CMS when you’re ready to publish."
              : "Build and publish a static Astro site with a journal and contact forms. Manage published content in Three Acts Source."}
          </Typography.Lede>
          <div className="mt-xl">
            <Button.Link href={siteCapabilities.commerce ? "/shop" : "/docs"} size="lg" icon="arrow">
              {siteCapabilities.commerce ? "Shop the template" : "Read the docs"}
            </Button.Link>
          </div>
        </div>
      </Section.Container>
      {coverImage && (
        <Section.Container className="mt-6xl">
          <span className="block aspect-hero w-full overflow-hidden bg-block">
            <Image src={coverImage.src} alt={coverImage.alt} width={1318} height={608} loading="eager" className="size-full object-cover" />
          </span>
        </Section.Container>
      )}
    </div>
  );
}
