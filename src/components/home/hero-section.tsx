import { siteCapabilities } from "../../site-capabilities";
import text from "../../text/home.json";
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
 * Not wrapped in Section.Root: it owns its spacing. The section below brings its own on desktop only.
 */
export function HeroSection({ coverImage }: HeroSectionProps) {
  return (
    <div className="pb-6xl pt-6xl desktop:pb-2xl">
      <Section.Container>
        <div className="mx-auto max-w-measure text-center">
          <Typography.Display>{text.hero.title}</Typography.Display>
          <Typography.Lede className="mx-auto mt-xl max-w-narrow">
            {siteCapabilities.commerce ? text.hero.shopLede : text.hero.contentLede}
          </Typography.Lede>
          <div className="mt-xl">
            <Button.Link href={siteCapabilities.commerce ? "/shop" : "/docs"} size="lg" icon="arrow">
              {siteCapabilities.commerce ? text.hero.shopLink : text.hero.docsLink}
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
