import assert from "node:assert/strict";
import test from "node:test";
import { toProduct } from "@three-acts/sdk/commerce";
import { isProductOption, loadProductOptions, remainingCategoryProducts } from "../src/content/product-options";
import { createSiteContent } from "../src/content/source";

const local = { category: "licenses", skus: ["TA-LIC-SINGLE", "TA-LIC-AGENCY"] };
const shared = {
  category: "licenses", sourceSite: "shop", sellerOrigin: "https://seller.example.test",
  editions: [{ storySku: local.skus[0], localSku: "LOCAL" }, { storySku: local.skus[1] }]
};
const demo = createSiteContent({ CONTENT_SOURCE: "mock" });
const fixture = async () => (await demo.listProducts(toProduct)).filter((p) => p.categorySlug === "licenses");

test("comparisons opt in per category, with one placement per edition and a complete grid on fallback", async () => {
  const products = await fixture();
  assert.deepEqual(await loadProductOptions(undefined, products), []);
  const options = await loadProductOptions(local, products);
  const remaining = remainingCategoryProducts(products, options);
  const offers = options.flatMap((option) => option.kind === "local" ? [option.offer] : []);
  assert.deepEqual(offers.map(({ sku }) => sku), local.skus);
  assert.deepEqual(remaining.map(({ sku }) => sku), ["TA-LIC-UNLIMITED"]);
  assert.ok(offers.every((offer) => isProductOption(offer.sku, [local])));
  for (const skus of [[], ["withdrawn"], [local.skus[0], local.skus[0]]]) {
    const fallback = await loadProductOptions({ ...local, skus }, products);
    assert.deepEqual(remainingCategoryProducts(products, fallback), products);
  }
});

test("only an explicit local mapping can add, even when the reader has an identical SKU and slug", async () => {
  const products = await fixture();
  const localProduct = {
    ...products[0], id: "ours", sku: "LOCAL", slug: "our-edition", title: "Regional licence",
    price: 6.99, currency: "ZAR", inventory: 2, availability: "low_stock" as const
  };
  const project = () => ({
    async listProjectRecords(collection: string, sourceSite?: string) {
      assert.deepEqual([collection, sourceSite], ["products", "shop"]);
      return demo.listProducts();
    }
  });
  const [mapped, link] = await loadProductOptions(shared, [localProduct, ...products], project);
  assert.equal(mapped.kind, "local");
  assert.equal(mapped.title, "Single-Site License");
  assert.deepEqual(mapped.offer, {
    productId: "ours", sku: "LOCAL", slug: "our-edition", title: "Regional licence",
    price: 6.99, currency: "ZAR", inventory: 2, availability: "low_stock"
  });
  assert.ok(isProductOption("LOCAL", [shared]));
  assert.ok(!isProductOption(local.skus[1], [shared]));
  assert.equal(link.kind, "link");
  assert.equal(mapped.seller?.href, "https://seller.example.test/shop/single-site-license");
  assert.equal(link.seller.href, "https://seller.example.test/shop/agency-license");
  assert.equal(link.seller.host, "seller.example.test");
  assert.ok(!("offer" in link));
  assert.doesNotMatch(JSON.stringify([mapped, link]), /"price":(?:799|249)|product-agency-license|TA-LIC-/);

  for (const invalid of [
    [], [{ ...localProduct, id: "" }], [{ ...localProduct, inventory: 1.5 }], [{ ...localProduct, price: 0.123 }],
    [{ ...localProduct, currency: "" }], [localProduct, { ...localProduct, id: "collision", slug: "another" }],
    [localProduct, { ...localProduct, id: "collision", sku: "ANOTHER" }]
  ]) {
    const [unmapped] = await loadProductOptions(shared, invalid, project);
    assert.equal(unmapped.kind, "link");
    assert.equal(unmapped.seller.href, "https://seller.example.test/shop/single-site-license");
  }
});

test("invalid sellers never become links and missing or denied stories never become local options", async () => {
  const products = await fixture();
  const unavailable = () => ({ async listProjectRecords(): Promise<never> { throw new Error("Access denied"); } });
  for (const sellerOrigin of ["javascript:void(0)", "http://insecure.test", "https://user@shop.test", "https://shop.test/path"]) {
    assert.deepEqual(await loadProductOptions({ ...shared, sellerOrigin }, products, unavailable), []);
  }
  assert.deepEqual(await loadProductOptions(shared, products, () => ({ async listProjectRecords() { return []; } })), []);
  const repeated = { ...shared, editions: shared.editions.map(({ storySku }) => ({ storySku, localSku: "same" })) };
  assert.deepEqual(await loadProductOptions(repeated, products, unavailable), []);
  await assert.rejects(loadProductOptions(shared, products, unavailable), /Access denied/);
});
