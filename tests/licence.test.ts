import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { toProduct, type Order } from "@three-acts/sdk/commerce";
import { createSiteContent } from "../src/content/source";
import { LicenceCentre } from "../src/components/account/licence-centre";
import { sampleLicence, upgradeEstimates } from "../src/components/account/licence";
import { OrdersPanel } from "../src/components/account/orders-panel";
import { ProductPage } from "../src/views/shop/product-page";

const demo = createSiteContent({ CONTENT_SOURCE: "mock" });
const products = await demo.listProducts(toProduct);
const [single, agency, unlimited] = ["single-site-license", "agency-license", "unlimited-license"]
  .map((slug) => products.find((product) => product.slug === slug)!);

function purchase(product = single, overrides: Partial<Order> = {}): Order {
  const { slug, sku, title, price, currency } = product;
  return {
    id: "record", orderNumber: "TA-123", customerEmail: "example@example.test", customerName: "Sample",
    status: "fulfilled", paymentStatus: "paid", paymentMethod: "card", placedAt: "2024-02-29T23:59:00Z",
    items: [{ slug, sku, title, unitPrice: price, lineTotal: price, quantity: 1, currency }],
    currency, itemCount: 1, merchandiseInclVat: price, subtotal: price, total: price, discountTotal: 0, discountCode: "",
    taxTotal: 0, shippingTotal: 0, freeShipping: true, shippingName: "", shippingAddress: "", shippingCity: "",
    shippingPostalCode: "", shippingCountry: "", trackingNumber: "", ...overrides
  };
}

test("the offline catalogue, pricing cards and help share terms and describe the external invitation", async () => {
  const faqs = await demo.listFaqs();
  const help = (id: string) => faqs.find((faq) => faq.id === "faq-" + id)!.answer;
  for (const product of [single, agency, unlimited]) {
    const pricing = renderToStaticMarkup(createElement(ProductPage.Pricing, { product }));
    const details = renderToStaticMarkup(createElement(ProductPage.Details, { product }));
    assert.match(pricing, /12 months from purchase/);
    assert.match(details, /What you get.*12 months from purchase.*renew only if you want new updates/i);
    assert.match(details, /GitHub invitation.*order number.*Contact page/);
    assert.doesNotMatch(pricing + details, /signed licence record|no expiry/i);
  }
  assert.match(help("updates-included"), /Single-Site, Agency and Unlimited.*12 months from purchase/);
  assert.match(help("licence-keys"), /GitHub invitation.*order number.*Contact page/);
  assert.doesNotMatch(help("payment-methods") + help("currency"), /PayPal|EFT|card/i);
  const payFast = products.find((product) => product.slug === "payfast-integration")!;
  assert.match(payFast.description, /PaymentProvider\.charge.*HostedPaymentProvider/s);
  assert.match(payFast.description, /still needs an implementation and sandbox acceptance/);
});

test("product details never infer licence or repository benefits from tags or a category", () => {
  const service = products.find(({ slug }) => slug === "setup-service")!;
  const adapter = products.find(({ slug }) => slug === "payfast-integration")!;
  const custom = { ...agency, description: "Your team gets **six weeks** of access." };
  const details = [service, adapter, custom].map((product) =>
    renderToStaticMarkup(createElement(ProductPage.Details, { product }))
  );
  assert.match(details[0], /calendar invite/);
  assert.match(details[1], /sandbox acceptance/);
  assert.match(details[2], /<strong[^>]*>six weeks<\/strong>/);
  assert.doesNotMatch(details.join(""), /template repo|12 months|one client site|signed licence record|no expiry/i);
});

test("order history omits the pilot by default, including for a qualifying purchase", () => {
  const render = (orders: Order[]) => renderToStaticMarkup(createElement(OrdersPanel, {
    history: { status: "loaded", orders }, onRetry: () => assert.fail("Unexpected retry")
  }));
  const html = render([purchase()]);
  assert.match(html, /TA-123/);
  assert.doesNotMatch(html, /Estimate an upgrade|Ask about renewal|mailto:/);
  assert.doesNotMatch(render([]), /download|licence key/i);
});

test("one discounted unit uses net paid cents and the original UTC anniversary", () => {
  const order = purchase(single, { total: 224.10, discountTotal: 24.90, discountCode: "WELCOME10" });
  const licence = sampleLicence([order]);
  assert.ok(licence && "tier" in licence);
  assert.equal(licence.updatesEnd.toISOString(), "2025-02-28T23:59:00.000Z");
  const before = sampleLicence([order], licence.updatesEnd.getTime() - 1);
  const after = sampleLicence([order], licence.updatesEnd.getTime());
  assert.ok(before && "tier" in before && !before.updatesEnded);
  assert.ok(after && "tier" in after && after.updatesEnded);
  assert.equal(licence.creditCents, 22410);
  assert.deepEqual(upgradeEstimates(licence, products), [
    { name: "Agency", price: 799, difference: 574.90 },
    { name: "Unlimited", price: 1999, difference: 1774.90 }
  ]);
  const html = renderToStaticMarkup(createElement(LicenceCentre, { orders: [order] }));
  assert.match(html, /28 February 2025/);
  assert.match(html, /Ask about renewal/);
  assert.doesNotMatch(html, /example@example.test/);
});

test("Agency has one possible upgrade, Unlimited separates support from updates", () => {
  const licence = sampleLicence([purchase(agency)]);
  assert.ok(licence && "tier" in licence);
  assert.deepEqual(upgradeEstimates(licence, products), [{ name: "Unlimited", price: 1999, difference: 1200 }]);
  const html = renderToStaticMarkup(createElement(LicenceCentre, { orders: [purchase(unlimited)] }));
  assert.match(html, /one year of priority support/);
  assert.doesNotMatch(html, /Estimate an upgrade/);
});

test("no coverage or estimate from repeat purchases, bundled, incomplete, inconsistent or unsettled orders", () => {
  const order = purchase();
  const other = purchase(agency, { orderNumber: "TA-124" });
  const bundle = products.find(({ slug }) => slug === "agency-bundle")!;
  const cases = [
    [order, { ...order, orderNumber: "TA-125" }], [order, other], [purchase(bundle)], [order, purchase(bundle)],
    [purchase(single, { items: [...order.items, ...other.items], itemCount: 2, subtotal: 1048,
      merchandiseInclVat: 1048, discountCode: "WELCOME10", discountTotal: 104.8, total: 943.2 })],
    [purchase(single, { itemCount: 2 })], // malformed sibling dropped by the order mapper
    [purchase(single, { items: [{ ...order.items[0], sku: "DIFFERENT" }] })],
    [purchase(single, { items: [{ ...order.items[0], quantity: 2 }], itemCount: 2 })],
    ...([
      { status: "pending" }, { status: "cancelled" }, { status: "paid" }, { status: "refunded" },
      { paymentStatus: "refunded" }, { paymentStatus: "partially_refunded" }, { refundedTotal: 1 },
      { paymentStatus: "failed" }, { total: 0, discountTotal: 249 }, { total: 224.10, discountTotal: 24.89 },
      { shippingTotal: 10, total: 259 }, { currency: "EUR" }, { total: 249.001 }, { placedAt: "2025-02-30T00:00:00Z" }
    ] satisfies Partial<Order>[]).map((values) => [purchase(single, values)])
  ];
  for (const orders of cases) {
    const licence = sampleLicence(orders);
    assert.ok(licence && "reason" in licence);
    const html = renderToStaticMarkup(createElement(LicenceCentre, { orders }));
    assert.match(html, /href="\/contact"/);
    assert.doesNotMatch(html, /Updates until|Estimate an upgrade|mailto:/);
  }
  assert.equal(sampleLicence([]), undefined);
  assert.equal(sampleLicence([purchase(products.find(({ slug }) => slug === "setup-service")!)]), undefined);
});

test("missing, ambiguous, unavailable, lower-priced or different-currency targets never get a price", () => {
  const licence = sampleLicence([purchase()]);
  assert.ok(licence && "tier" in licence);
  assert.deepEqual(upgradeEstimates(licence, [agency, agency]), []);
  for (const changes of [
    { currency: "EUR" }, { price: 249 }, { price: 230 }, { inventory: 0 }, { price: 799.0001 },
    { availability: "preorder" }, { availability: "discontinued" }, { sku: "MISMATCH" }, { slug: "different" }
  ] as const) {
    assert.deepEqual(upgradeEstimates(licence, [{ ...agency, ...changes }]), []);
  }
});
