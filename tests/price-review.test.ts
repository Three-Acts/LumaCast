import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { QuoteResponse } from "@three-acts/sdk/commerce";
import { countryChoice, estimateLabel, SHIPPING_COUNTRIES } from "../src/components/checkout/countries";
import { QuoteChange } from "../src/components/checkout/quote-change";
import { createSiteContent } from "../src/content/source";

test("the sample FAQ covers the selectable markets, and saved destinations must match a choice", async () => {
  const faqs = await createSiteContent({ CONTENT_SOURCE: "mock" }).listFaqs();
  const market = faqs.find((item) => item.question === "Which billing countries do you accept?");
  assert.ok(market);
  for (const { code, name } of SHIPPING_COUNTRIES) {
    assert.ok(market.answer.includes(name), name);
    assert.equal(countryChoice(name), code);
    assert.equal(countryChoice(code.toLowerCase()), code);
  }
  assert.equal(countryChoice(" Kenya "), "KE");
  assert.equal(countryChoice("CH"), undefined);
  assert.equal(countryChoice(null), undefined);
  assert.equal(estimateLabel("ZA"), "Estimated for South Africa");
});

function snapshot(unitPrices: number[], revision: string): QuoteResponse {
  const total = unitPrices.reduce((sum, price) => sum + price, 0);
  return {
    revision, currency: "USD",
    pricedLines: unitPrices.map((unitPrice, i) => ({
      slug: `kit-${i}`, sku: `KIT-${i}`, title: `Kit ${i}`, quantity: 1, unitPrice
    })),
    breakdown: {
      itemCount: unitPrices.length, currency: "USD", total, subtotal: total, merchandiseInclVat: total,
      discountTotal: 0, shippingTotal: 0, taxTotal: 0, freeShipping: true
    }
  };
}

test("offsetting changes identify both affected titles with their old and new unit prices", () => {
  const previous = snapshot([30, 50, 10], "a".repeat(64));
  const quote = snapshot([35, 45, 10], "b".repeat(64));
  const markup = renderToStaticMarkup(createElement(QuoteChange, {
    review: { previous, quote, discountRemoved: false, confirmLabel: "Confirm updated prices" }
  }));
  assert.match(markup, /still \$90\.00/);
  assert.match(markup, /Kit 0.*\$30\.00 to \$35\.00/);
  assert.match(markup, /Kit 1.*\$50\.00 to \$45\.00/);
  assert.doesNotMatch(markup, /Kit 2/);
});

test("a revised tax and shipping mix is visible even at the same amount due", () => {
  const previous = snapshot([200], "a".repeat(64));
  const quote = snapshot([200], "b".repeat(64));
  Object.assign(previous.breakdown, { taxTotal: 20, shippingTotal: 50, total: 270, freeShipping: false });
  Object.assign(quote.breakdown, { taxTotal: 30, shippingTotal: 40, total: 270, freeShipping: false });
  const markup = renderToStaticMarkup(createElement(QuoteChange, {
    review: { previous, quote, discountRemoved: false, confirmLabel: "Confirm updated prices" }
  }));
  assert.match(markup, /Shipping.*\$50\.00 to \$40\.00/);
  assert.match(markup, /Tax.*\$20\.00 to \$30\.00/);
  assert.doesNotMatch(markup, /Kit 0/);
});

test("a tab editing the cart identifies quantities, removals and additions by title", () => {
  const previous = snapshot([30, 50], "a".repeat(64));
  const quote = snapshot([30, 20], "b".repeat(64));
  quote.pricedLines[0].quantity = 2;
  quote.pricedLines[1] = { ...quote.pricedLines[1], slug: "guide", title: "Guide" };
  Object.assign(quote.breakdown, { total: 80, subtotal: 80, merchandiseInclVat: 80, itemCount: 3 });
  const markup = renderToStaticMarkup(createElement(QuoteChange, {
    review: { previous, quote, cartChanged: true, discountRemoved: false, confirmLabel: "Confirm updated cart" }
  }));
  assert.match(markup, /Kit 0.*1 × \$30\.00 to 2 × \$30\.00/);
  assert.match(markup, /Kit 1.*Removed · 1 × \$50\.00/);
  assert.match(markup, /Guide.*Added · 1 × \$20\.00/);
});
