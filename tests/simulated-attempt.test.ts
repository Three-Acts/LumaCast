import assert from "node:assert/strict";
import test from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { CheckoutRequest } from "@three-acts/sdk/commerce";
import { isUncertainSubmission, prepareSimulation } from "../src/components/checkout/simulated-attempt";

test("simulation retains a private binding only for the original request and principal", async (t) => {
  const records = new Map<string, string>();
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true, value: {
      sessionStorage: {
        getItem: (key: string) => records.get(key),
        setItem: (key: string, value: string) => records.set(key, value),
        removeItem: (key: string) => records.delete(key)
      }
    }
  });
  t.after(() => {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  });
  const request: CheckoutRequest = {
    lines: [{ slug: "slot", quantity: 1 }], paymentMethod: "eft", notes: "Private note",
    customer: { name: "Private buyer", email: "buyer@example.test" },
    shipping: { name: "Private recipient", address: "1 Address", city: "Town", postalCode: "12345", country: "US", method: "domestic" }
  };
  const first = await prepareSimulation(request, undefined, "original");
  const retry = await prepareSimulation(structuredClone(request), undefined, "changed");
  assert.equal(retry.key, first.key);
  assert.deepEqual(retry.snapshot, { updatedAt: "original", lines: request.lines });
  assert.notEqual((await prepareSimulation(request, "member", "original")).key, first.key);
  assert.doesNotMatch([...records.values()].join(" "), /Private|buyer@example|Address|12345/);
  const changed = { ...request, marketingOptInChanged: true, marketingOptIn: false };
  const next = await prepareSimulation(changed, undefined, "original");
  assert.notEqual(next.key, first.key);
  first.finish();
  assert.equal((await prepareSimulation(changed, undefined, "original")).key, next.key);
  next.finish();
  assert.notEqual((await prepareSimulation(changed, undefined, "original")).key, next.key);
});

test("an unreadable or interrupted submission requires exact retry, explicit client errors allow correction", () => {
  for (const kind of ["network", "timeout", "unreadable", "aborted"] as const) {
    assert.equal(isUncertainSubmission(new ApiRequestError(kind, "interrupted", "Request interrupted.")), true);
  }
  assert.equal(isUncertainSubmission(new ApiRequestError("api", "unavailable", "Try again", 503)), true);
  assert.equal(isUncertainSubmission(new ApiRequestError("api", "payment_unavailable", "Payment unavailable", 503)), false);
  assert.equal(isUncertainSubmission(new ApiRequestError("api", "cart_changed", "Review cart", 409)), false);
});
