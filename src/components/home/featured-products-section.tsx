import type { Product } from "@three-acts/sdk/commerce";
import { Grid } from "../layout/grid";
import { Section } from "../layout/section";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Card } from "../ui/card";
import { pagePath } from "../../content/routable";
import text from "../../text/home.json";

type FeaturedProductsSectionProps = {
  /** Already selected/ordered by the caller — featured products first, up to 6. */
  products: Product[];
};

const AVAILABILITY_LABEL: Partial<Record<Product["availability"], string>> = {
  preorder: text.featured.preorder
};

/** "Featured pieces" — a grid of featured (then most-recent) live products. */
export function FeaturedProductsSection({ products }: FeaturedProductsSectionProps) {
  if (products.length === 0) {
    return null;
  }

  return (
    <Section.Root>
      <Section.Container>
        <Section.Header
          eyebrow={text.featured.eyebrow}
          title={text.featured.title}
          lede={text.featured.lede}
          action={
            <Button.Link href="/shop" variant="ghost" icon="arrow">
              {text.featured.shopLink}
            </Button.Link>
          }
        />
        <Grid.Root cols={3}>
          {products.map((product) => {
            const availabilityLabel = AVAILABILITY_LABEL[product.availability];
            return (
              <Card.Product
                key={product.slug}
                title={product.title}
                href={pagePath("/shop", product.slug)}
                image={product.images[0]!}
                price={product.price}
                compareAtPrice={product.compareAtPrice}
                currency={product.currency}
                meta={availabilityLabel && <Badge.Root variant="solid">{availabilityLabel}</Badge.Root>}
              />
            );
          })}
        </Grid.Root>
      </Section.Container>
    </Section.Root>
  );
}
