import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Order } from "@three-acts/sdk/commerce";
import { OrdersPanel, type OrderHistory } from "../src/components/account/orders-panel";

function render(history: OrderHistory) {
  return renderToStaticMarkup(createElement(OrdersPanel, { history, onRetry: () => assert.fail("unexpected retry") }));
}

test("orders never confuse loading, a recoverable error and an empty purchase history", () => {
  const loading = render({ status: "loading" });
  assert.match(loading, /role="status".*Loading your orders/);
  assert.doesNotMatch(loading, /Retry|No orders yet/);

  const error = render({ status: "error" });
  assert.match(error, /role="alert".*We couldn’t load your orders/);
  assert.match(error, /<button[^>]*>Retry<\/button>/);
  assert.doesNotMatch(error, /Loading your orders|No orders yet/);

  const empty = render({ status: "loaded", orders: [] });
  assert.match(empty, /No orders yet/);
  assert.doesNotMatch(empty, /Loading your orders|Retry/);
});

test("expanded purchases explain the recorded total and distinguish a partial refund from fulfilment", () => {
  const order: Order = {
    id: "order-1", orderNumber: "TA-1", placedAt: "2026-11-01", status: "paid", paymentStatus: "paid", paymentMethod: "card",
    customerName: "Jade", customerEmail: "jade@example.test", shippingName: "Jade", shippingAddress: "", shippingCity: "",
    shippingCountry: "ZA", shippingPostalCode: "", trackingNumber: "",
    items: [{ slug: "apron", sku: "1", title: "Apron", quantity: 1, unitPrice: 115, lineTotal: 115, currency: "USD" }],
    currency: "USD", itemCount: 1, merchandiseInclVat: 115, subtotal: 100, discountCode: "WELCOME10", discountTotal: 10,
    taxTotal: 13.5, shippingTotal: 25, total: 128.5, freeShipping: false
  };
  const paid = render({ status: "loaded", orders: [order] });
  assert.match(paid, /Payment received/);
  assert.doesNotMatch(paid, />Paid<|Demo/);
  const demo = render({ status: "loaded", orders: [{ ...order, simulated: true }] });
  assert.match(demo, /Paid · Demo/);
  assert.doesNotMatch(demo, /Payment received/);
  const eft: Order = { ...order, paymentMethod: "eft", paymentStatus: "awaiting", status: "pending" };
  assert.match(render({ status: "loaded", orders: [{ ...eft, simulated: true }] }), /Awaiting EFT · Demo/);
  assert.doesNotMatch(render({ status: "loaded", orders: [eft] }), /Demo/);
  const cancelled = render({ status: "loaded", orders: [{ ...eft, status: "cancelled", simulated: true }] });
  assert.match(cancelled, /Cancelled · Demo/);
  assert.doesNotMatch(cancelled, /Awaiting/);
  const refund = render({ status: "loaded", orders: [{ ...order, paymentStatus: "refunded", simulated: true }] });
  assert.match(refund, /Refunded · Demo/);
  const text = paid.replace(/<[^>]+>/g, " ");
  assert.match(text, /Subtotal\s+\$100.00.*Discount \(WELCOME10\)\s+−\$10.00/);
  assert.match(text, /Shipping\s+\$25.00.*Tax\s+\$13.50.*Total\s+\$128.50/);

  const partial = render({
    status: "loaded",
    orders: [{ ...order, paymentStatus: "partially_refunded", status: "shipped", refundedTotal: 25 }]
  });
  assert.match(partial, /Shipped.*Partially refunded.*Original total/);
  assert.doesNotMatch(partial, /Payment received|>Paid</);
});
