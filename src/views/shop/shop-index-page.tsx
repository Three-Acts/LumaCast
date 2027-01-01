import type { Product, ProductCategory } from "@three-acts/sdk/commerce";
import { Grid } from "../../components/layout/grid";
import { Section } from "../../components/layout/section";
import { ProductGrid, sortProductsForGrid } from "../../components/shop/product-grid";
import { Tile } from "../../components/ui/tile";
import type { PageMeta } from "../../page-meta";
import { pagePath } from "../../content/routable";
import { twoDigits } from "../../lib/format";
import text from "../../text/shop.json";

export type ShopIndexPageProps = {
  meta: PageMeta;
  categories: ProductCategory[];
  products: Product[];
};

/**
 * `/shop`: a Section.Header ("Shop" → "Everything in the template"), a 4-up
 * Tile grid of every category, then the full product grid (featured pieces
 * first — see `sortProductsForGrid`).
 */
export function ShopIndexPage({ meta, categories, products }: ShopIndexPageProps) {
  const sortedCategories = [...categories].sort((a, b) => a.sortOrder - b.sortOrder);
  const sortedProducts = sortProductsForGrid(products);

  return (
    <>
      <Section.Root className="pb-0">
        <Section.Container>
          <Section.Header eyebrow={text.eyebrow} titleAs="h1" title={text.title} lede={meta.seo.description} />
          <Grid.Root cols={4}>
            {sortedCategories.map((category, index) => (
              <Tile.Root
                key={category.id}
                mark={twoDigits(index + 1)}
                title={category.name}
                description={category.description}
                href={pagePath("/shop/category", category.slug)}
              />
            ))}
          </Grid.Root>
        </Section.Container>
      </Section.Root>

      <Section.Root>
        <Section.Container>
          <Section.Header title={text.productsTitle} lede={text.productsLede} />
          <ProductGrid products={sortedProducts} />
        </Section.Container>
      </Section.Root>
    </>
  );
}

export default ShopIndexPage;
