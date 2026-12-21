import assert from "node:assert/strict";
import { test } from "node:test";
import type { Session } from "@three-acts/sdk/auth";
import type { Order } from "@three-acts/sdk/commerce";
import { readGuestReceipt, writeGuestReceipt } from "../src/components/checkout/last-order";
import { createShopperApiFetch } from "../src/lib/api-client";
import { sessionStore } from "../src/lib/session-store";

function session(id: string): Session {
  return {
    token: `fixture-${id}`,
    expiresAt: "2099-01-01T00:00:00Z",
    user: { id, email: `${id}@example.test`, name: id, scope: "shop" }
  };
}

test("an opened profile or receipt cannot submit a request with a replacement shopper session", async (context) => {
  const tokens: (string | null)[] = [];
  context.mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    tokens.push(new Headers(init?.headers).get("Authorization"));
    return Response.json({ ok: true, data: {} });
  });
  const firstShopper = createShopperApiFetch("first");
  try {
    sessionStore.set(session("first"));
    await firstShopper("/auth/account");
    sessionStore.set(session("second"));
    await assert.rejects(firstShopper("/auth/account", { method: "PUT" }), /session changed/i);
    assert.deepEqual(tokens, ["Bearer fixture-first"]);
  } finally {
    sessionStore.set(null);
  }
});

test("guest receipts contain only order summary data and match the requested order", () => {
  const order: Order = {
    id: "record", orderNumber: "TA-123", customerName: "Buyer", customerEmail: "buyer@example.test",
    status: "paid", paymentStatus: "paid", paymentMethod: "card", items: [], discountCode: "",
    placedAt: "2026-12-11T00:00:00Z", shippingName: "Buyer", shippingAddress: "12 Example Place",
    shippingCity: "Example City", shippingPostalCode: "00000", shippingCountry: "US", trackingNumber: "TRACK",
    currency: "USD", itemCount: 0, merchandiseInclVat: 0, subtotal: 0, discountTotal: 0,
    taxTotal: 0, shippingTotal: 0, total: 0, freeShipping: true
  };
  let stored: string | null = null;
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { sessionStorage: { setItem: (_key: string, value: string) => { stored = value; }, getItem: () => stored } }
  });

  try {
    writeGuestReceipt(order);
    assert.equal(readGuestReceipt("TA-124"), undefined);
    const receipt = readGuestReceipt(order.orderNumber);
    assert.equal(receipt?.orderNumber, order.orderNumber);
    assert.doesNotMatch(stored ?? "", /buyer@example.test|Example Place|shippingName|trackingNumber/);
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
