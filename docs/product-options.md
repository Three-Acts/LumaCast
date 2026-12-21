# Comparing editions

The pilot uses a published product category as the parent page. Set its name and description once. Each edition is an ordinary product with its own short summary, SKU, slug, selling price and stock. Its long description is optional. Editors can change the common introduction in one place. They still maintain one sellable record per edition.

To try it on a commerce website, set the `productComparisons` array in `src/content/product-options.ts` and rebuild. Leave the array empty for the standard category grid. Use one comparison per category and exact, distinct SKUs.

```ts
export const productComparisons: readonly ProductComparison[] = [
  { category: "licenses", skus: ["TA-LIC-SINGLE", "TA-LIC-AGENCY"] }
];
```

Visit `/shop/category/licenses`. The two editions have independent Add controls, followed by the remaining products. Choosing either through its own detail page preserves the same selection. A shopper can add both, change quantities and reload. Compare this with opening two detail pages from the standard grid.

## Presenting another website’s product

Enable project content for `products` on the API. Both sites need the commerce capability. Publish the parent category on the reading website. Use the configured source site slug and its public HTTPS origin, without a trailing slash. For example, the following website sells a local edition and directs agency buyers to the seller.

```ts
export const productComparisons: readonly ProductComparison[] = [
  {
    category: "licenses",
    sourceSite: "shop",
    sellerOrigin: "https://store.example.com",
    editions: [
      { storySku: "TA-LIC-SINGLE", localSku: "REGIONAL-SINGLE" },
      { storySku: "TA-LIC-AGENCY" }
    ]
  }
];
```

Check the shared summary accurately describes the mapped offer. Only its title and short description supply copy. The API still uses the reader’s local product, discounts, orders and inventory. An unmapped edition, a missing local product or ambiguous local SKU links to the source detail page. A sold-out local product remains local. With no local mappings, all shared options link out.

A withdrawn story disappears after rebuilding. If a mapped local product disappears or changes identity before the next build, the live check restores the seller link. Draft and staging snapshots omit project comparisons. Denied project reads block the published build.

## Verification and recovery

Apply API migration `20261212104546_product_selection.sql` before enabling the pilot on a hosted store. Deploy the matching SDK and API. A selected edition carries its product ID and SKU alongside its slug. Changing the SKU or replacing the record, even at the same price, requires removing the old selection and choosing again. Existing slug-only baskets retain their previous behavior. Refund history keeps the original order lines. An order-level refund does not assign amounts to individual editions.

Use disposable data. Give one edition one unit and the other two. Quote both, replace the first SKU and confirm checkout refuses the old selection without consuming stock or a code. Restore the selection and purchase the last unit. Reopen the comparison and check that only the first edition is sold out. Check each website’s orders, stock and promotion use under its own scope.
