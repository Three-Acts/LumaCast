import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import type { CheckoutRequest, Customer } from "@three-acts/sdk/commerce";
import { checkoutContact, checkoutDetails } from "../src/components/checkout/checkout-details";
import { checkoutErrorField, validateDetails } from "../src/components/checkout/checkout-errors";
import { finishGuestRetry, forgetGuestSession, guestRetryExpiry, saveGuestRetry, takeGuestRetry } from "../src/components/checkout/guest-retry";

const destination = { defaultCountry: "US", delivery: false };
const billing = { name: "Buyer", address: "8 Billing Road", city: "Cape Town", country: "ZA", postalCode: "8001" };
const member: Customer = {
  ...billing, id: "member", email: "shopper@example.test", phone: "082", marketingOptIn: true, totalOrders: 1, lifetimeValue: 35
};
const order: CheckoutRequest = {
  lines: [], customer: { name: "Buyer", email: member.email, phone: "123" },
  shipping: { ...billing, name: "Recipient", address: "Office", method: "domestic" }, billing,
  notes: "Private", marketingOptIn: true, paymentMethod: "card"
};

test("validation follows displayed order, including the mirrored name and separate delivery", () => {
  assert.deepEqual(Object.keys(validateDetails(checkoutDetails({}, destination), false)), [
    "customer.name", "customer.email", "shipping.name", "shipping.address", "shipping.city", "shipping.postalCode"
  ]);
  const edited = checkoutDetails({ name: "Buyer" }, destination);
  assert.equal(Object.keys(validateDetails(edited, false)).length, 4);
  const separate = checkoutDetails({ name: "Buyer", billing, separateBilling: true }, { ...destination, delivery: true });
  assert.equal(separate.shipping.name, "");
  assert.equal(separate.shipping.address, "");
  assert.equal(checkoutErrorField("billing.postalCode is required.", separate, false), "billing.postalCode");
  assert.equal(checkoutErrorField("billing.postalCode is required.", edited, false), "shipping.postalCode");
  assert.equal(checkoutErrorField("customer.email is required.", edited, true), undefined);
});

test("late profile fills only untouched fields and never reverses a deliberate false or a cleared value", () => {
  const choice = { marketingOptIn: false, phone: "", billing: { address: "", country: "US" } };
  const details = checkoutDetails(choice, destination, member, member.email);
  assert.equal(details.marketingOptIn, false);
  assert.equal(details.phone, "");
  assert.equal(details.shipping.address, "");
  assert.equal(details.shipping.city, member.city);
  assert.equal(details.shipping.country, "US");
  const contact = checkoutContact(details, false, choice.marketingOptIn);
  assert.equal(contact.marketingOptIn, false);
  assert.equal(contact.marketingOptInChanged, true);
  assert.equal(checkoutContact(details, false).marketingOptInChanged, undefined);
  assert.equal(checkoutDetails({}, destination, member).marketingOptIn, true);
  assert.equal(checkoutDetails({}, { ...destination, chosenCountry: "KE" }, member).shipping.country, "KE");
  assert.equal(checkoutDetails({}, destination, { ...member, country: "XX" }).shipping.country, "");
});

function storageFixture(context: TestContext) {
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  function createStorage() {
    const values = new Map<string, string>();
    return {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      raw: () => [...values.values()].join("")
    };
  }
  const tab = {
    opener: false, sessionStorage: createStorage(), localStorage: createStorage(),
    navigation: { currentEntry: { key: "return" }, entries: () => [{ key: "return" }] }
  };
  Object.defineProperty(globalThis, "window", { configurable: true, value: tab });
  context.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return tab;
}

test("only a verified early failure offers a single-use billing draft, without recipient or payment data", async (context) => {
  const tab = storageFixture(context);
  await saveGuestRetry("payment-id", order);
  assert.equal(guestRetryExpiry(), undefined);
  assert.deepEqual(JSON.parse(tab.sessionStorage.raw()).details, { name: "Buyer", email: member.email, billing });
  assert.doesNotMatch(tab.sessionStorage.raw(), /payment-id|Recipient|Office|marketing|phone|card|Private/);
  assert.doesNotMatch(tab.localStorage.raw(), /Buyer|Billing|shopper/);
  await finishGuestRetry("other-payment", "failed");
  assert.equal(guestRetryExpiry(), undefined);
  await finishGuestRetry("payment-id", "failed");
  assert.deepEqual(takeGuestRetry()?.billing, billing);
  assert.equal(takeGuestRetry(), undefined);
});

test("45-minute expiry, expired reuse, another tab, payment or sign-in cannot restore a draft", async (context) => {
  const tab = storageFixture(context);
  let now = 1_000_000;
  context.mock.method(Date, "now", () => now);
  await saveGuestRetry("a", order);
  now += 45 * 60_000;
  await finishGuestRetry("a", "expired");
  assert.ok(guestRetryExpiry()! <= now);
  assert.doesNotMatch(tab.sessionStorage.raw(), /Buyer|Billing|shopper/);
  assert.equal(takeGuestRetry(), undefined);
  for (const action of ["expire", "opener", "new tab", "paid", "sign in"]) {
    tab.opener = false;
    tab.navigation.entries = () => [{ key: "return" }];
    await saveGuestRetry("a", order);
    await finishGuestRetry("a", "failed");
    if (action === "expire") now += 15 * 60_000;
    if (action === "opener") tab.opener = true;
    if (action === "new tab") tab.navigation.entries = () => [{ key: "new-tab" }];
    if (action === "paid") await finishGuestRetry("a", "paid");
    if (action === "sign in") forgetGuestSession();
    assert.equal(takeGuestRetry(), undefined, action);
    assert.equal(tab.sessionStorage.raw(), "");
  }
});

test("a collected order sends one address, the billing one, with the collection method", () => {
  const collected = checkoutDetails({ name: "Buyer", billing, shipping: { address: "Office" } }, { ...destination, delivery: false });
  const contact = checkoutContact(collected, false, undefined, true);
  assert.deepEqual(contact.shipping, { ...billing, method: "collection" });
  assert.equal("billing" in contact, false);
  assert.equal(checkoutContact(collected, true).shipping.method, "domestic");
});
