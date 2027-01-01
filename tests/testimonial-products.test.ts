import assert from "node:assert/strict";
import test from "node:test";
import type { Testimonial } from "@three-acts/sdk/content";
import type { Product } from "@three-acts/sdk/commerce";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { Card } from "../src/components/ui/card";
import { withTestimonialProducts } from "../src/views/home/select";

test("a quote links to its product and stands alone without a shop or once the product is gone", () => {
  const quote = (productSlug?: string) => ({ id: "t", customerName: "Ada", quote: "Good.", productSlug, rating: 5, featured: false, sortOrder: 1 }) as Testimonial;
  const products = [{ slug: "chair", title: "Oak chair" }] as Product[];
  const [linked, gone, plain] = withTestimonialProducts([quote("chair"), quote("table"), quote()], products);
  assert.deepEqual(linked.product, { title: "Oak chair", href: "/shop/chair" });
  assert.equal(gone.product, undefined);
  assert.equal(plain.product, undefined);
  assert.equal(withTestimonialProducts([quote("chair")], [])[0].product, undefined);
  const render = (item: typeof linked) =>
    renderToStaticMarkup(createElement(Card.Testimonial, { quote: item.quote, customerName: item.customerName, product: item.product }));
  assert.match(render(linked), /<a href="\/shop\/chair"[^>]*>Oak chair<\/a>/);
  assert.doesNotMatch(render(gone), /<a /);
});
