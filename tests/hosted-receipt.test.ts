import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { HostedCheckoutResponse } from "@three-acts/sdk/commerce";
import { HostedReceipt } from "../src/components/checkout/hosted-receipt";
import { PaymentEnded } from "../src/components/checkout/payment-receipt";
import { Price } from "../src/components/ui/price";
import { ContactDetails } from "../src/components/info/contact-details";

type Payment = HostedCheckoutResponse["payment"];

const receipt = {
  currency: "USD", subtotal: 14, discountTotal: 2, shippingTotal: 0, taxTotal: 0, total: 12,
  items: [{ title: "Design", quantity: 2, lineTotal: 10 }, { title: "Setup", quantity: 1, lineTotal: 4 }]
};
const payment: Payment = { attemptId: "private", status: "paid", orderNumber: "TA-1", receipt };
const render = (value: Payment) => renderToStaticMarkup(createElement(HostedReceipt, { payment: value }));

test("a guest can save just the bound receipt, including a later refund and net payment", () => {
  const initial = render(payment);
  assert.match(initial, /Design × 2/);
  assert.match(initial, /Setup × 1/);
  assert.match(initial, /Discount/);
  assert.match(initial, /Total paid/);
  for (const refundedTotal of [5, 12]) {
    const html = render({ ...payment, refund: { refundedTotal, currency: "USD", total: 12 } });
    assert.doesNotMatch(html, /private|Total paid/);
    const text = decodeURIComponent(html.match(/href="data:text\/plain;charset=utf-8,([^"]+)"/)![1]);
    assert.match(text, /Order TA-1/);
    assert.match(text, refundedTotal === 5 ? /Partially refunded/ : /Refunded/);
    assert.match(text, /Design × 2/);
    assert.ok(text.includes(`Amount returned  $${refundedTotal}.00`));
    assert.ok(text.includes(`Net paid  $${12 - refundedTotal}.00`));
  }
});

test("an item priced at zero reads Free on the page and in the saved receipt, and totals stay amounts", () => {
  const items = [{ title: "Sample", quantity: 1, lineTotal: 0 }, { title: "Setup", quantity: 1, lineTotal: 4 }];
  const html = render({ ...payment, receipt: { ...receipt, items, subtotal: 4, discountTotal: 4, total: 0 } });
  assert.match(html, /Sample × 1<\/span><span[^>]*>Free<\/span>/);
  assert.match(html, /Setup × 1<\/span><span[^>]*>\$4\.00<\/span>/);
  assert.match(html, /<dt>Total paid<\/dt><dd[^>]*>\$0\.00<\/dd>/);
  assert.match(decodeURIComponent(html), /Sample × 1 {2}Free\n/);
  assert.match(renderToStaticMarkup(createElement(Price.Root, { amount: 0, currency: "ZAR" })), />Free</);
});

test("a collected order says so on the page and in the saved receipt", () => {
  const collected = { ...receipt, collection: true };
  const html = render({ ...payment, receipt: collected });
  assert.match(html, /Collection\..*where and when to collect/);
  assert.match(decodeURIComponent(html), /where and when to collect[^]*where and when to collect/);
  assert.doesNotMatch(render(payment), /where and when to collect/);
});

test("missing receipt, order reference or proof never offers a saved purchase", () => {
  assert.equal(render({ ...payment, receipt: undefined }), "");
  assert.match(render({ ...payment, receipt: null }), /Check receipt again/);
  assert.doesNotMatch(render({ ...payment, receipt: null }), /Save receipt/);
  assert.equal(render({ ...payment, orderNumber: undefined }), "");
  for (const status of ["expired", "failed", "pending"] as const) assert.equal(render({ ...payment, status }), "");
  const summary = render({ ...payment, receipt: undefined, refund: { refundedTotal: 12, total: 12, currency: "USD" } });
  assert.match(summary, /Refunded/);
  assert.doesNotMatch(summary, /Save receipt/);
});

test("a payment that failed or expired asks a charged shopper to contact support before paying again", () => {
  for (const [status, title] of [["failed", "Payment failed"], ["expired", "Your time to pay ran out"]] as const) {
    const html = renderToStaticMarkup(createElement(PaymentEnded, { status }));
    assert.ok(html.includes(title));
    assert.match(html, /href="\/checkout"[^>]*>Return to checkout<\/a> to try again\./);
    assert.match(html, /If you were charged, <a href="\/contact#order-help"[^>]*>contact support<\/a> before paying again\./);
  }
});

test("guest recovery guidance is available from the commerce contact page without payment state", () => {
  const help = renderToStaticMarkup(createElement(ContactDetails, { orderHelp: true }));
  assert.match(help, /Lost your guest order number/);
  assert.match(help, /mailto:/);
  assert.match(help, /checkout address with the payment date, amount and currency/);
  assert.match(help, /leave out card and bank details/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(ContactDetails, {})), /guest order/);
});
