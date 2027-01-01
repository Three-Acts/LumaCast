import type { Product, ProductCategory } from "@three-acts/sdk/commerce";
import type { ReactNode } from "react";
import { Section } from "../../components/layout/section";
import { ProductGrid, sortProductsForGrid } from "../../components/shop/product-grid";
import { Breadcrumb } from "../../components/ui/breadcrumb";
import { Button } from "../../components/ui/button";
import { fill } from "../../lib/text";
import text from "../../text/shop.json";

export type ShopCategoryPageProps = {
  category: ProductCategory;
  products: Product[];
  children?: ReactNode;
};

/** `/shop/category/[slug]`: a breadcrumb, a Section.Header built from the category's own name/description, then that category's product grid (with an EmptyState when it has none). */
export function ShopCategoryPage({ category, products, children }: ShopCategoryPageProps) {
  const sorted = sortProductsForGrid(products);

  return (
    <Section.Root>
      <Section.Container>
        <Breadcrumb.Root items={[{ label: text.breadcrumb, href: "/shop" }, { label: category.name }]} className="mb-2xl" />
        <Section.Header eyebrow={text.eyebrow} titleAs="h1" title={category.name} lede={category.description} />
        {children}
        {children && sorted.length > 0 && <h2 className="mb-xl mt-4xl text-h3 text-ink">{fill(text.category.moreTitle, { category: category.name })}</h2>}
        {(!children || sorted.length > 0) && (
          <ProductGrid
            products={sorted}
            emptyTitle={text.category.emptyTitle}
            emptyDescription={text.category.emptyDescription}
            emptyAction={<Button.Link href="/shop">{text.category.shopLink}</Button.Link>}
          />
        )}
      </Section.Container>
    </Section.Root>
  );
}

export default ShopCategoryPage;
