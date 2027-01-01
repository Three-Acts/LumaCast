import type { Product } from "@three-acts/sdk/commerce";
import { Grid } from "../layout/grid";
import { Section } from "../layout/section";
import { Image } from "../ui/image";
import { Tile } from "../ui/tile";
import { Typography } from "../ui/typography";
import { twoDigits } from "../../lib/format";
import { mediaUrl } from "../../lib/media";
import text from "../../text/home.json";

type IntroSectionProps = {
  /** Up to 3 product images for the closing image row. */
  images: Product["images"];
};

/**
 * The AlterG-style two-column intro: a left column with the heading pinned
 * top and the story paragraph pinned to the bottom, a right column of value
 * Tiles, then a three-up row of `aspect-tall` images below the full grid.
 */
export function IntroSection({ images }: IntroSectionProps) {
  const row = images.filter((image) => mediaUrl(image.src)).slice(0, 3);

  return (
    <Section.Root>
      <Section.Container>
        <div className="grid gap-x-gap gap-y-gap-y tablet:grid-cols-story">
          <div className="flex flex-col justify-between gap-2xl">
            <Typography.Title className="max-w-measure">{text.introTitle}</Typography.Title>
            <p className="max-w-measure text-body text-ink">
              {text.intro}
            </p>
          </div>
          {/* Short copy: in these narrow tiles it may overhang its padding, never split a word. */}
          <Grid.Root cols={3} className="wrap-normal tablet:grid-cols-2 desktop:grid-cols-3">
            {Object.entries(text.values).map(([key, value], index) => (
              <Tile.Root key={key} mark={twoDigits(index + 1)} title={value.title} description={value.description} />
            ))}
          </Grid.Root>
        </div>
        {row.length > 0 && (
          <div className="mt-6xl">
            <Grid.Root cols={3}>
              {row.map((image, index) => (
                <span key={index} className="block aspect-tall w-full overflow-hidden bg-block">
                  <Image src={image.src} alt={image.alt} width={429} height={602} className="size-full object-cover" />
                </span>
              ))}
            </Grid.Root>
          </div>
        )}
      </Section.Container>
    </Section.Root>
  );
}
