import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { ApiRequestError } from "@three-acts/sdk";
import type { CheckoutRequest } from "@three-acts/sdk/commerce";
import {
  bindPaymentAttempt, PaymentBindingError, paymentWarning, outstandingMarker, outstandingPayment, paymentStatusPath,
  preparePaymentAttempt, readPaymentAttempt, replacePaymentAttempt, safePaymentRedirect, settlePaymentAttempt, startBoundCheckout
} from "../src/components/checkout/payment-attempt";
import { reconcilePurchase, remainingPurchase } from "../src/components/checkout/purchased-lines";
import { nextCheckDelay } from "../src/components/checkout/use-payment-status";
import { cartStore } from "../src/lib/cart";

const request: CheckoutRequest = {
  lines: [{ slug: "fixture", quantity: 1 }],
  customer: { name: "Fixture Buyer", email: "buyer@example.test" },
  shipping: { name: "Fixture Buyer", address: "12 Example Place", city: "Example City", country: "US", postalCode: "00000", method: "domestic" },
  notes: "Doorbell is broken",
  paymentMethod: "card"
};
const attemptId = "b3645135-3bbb-4ad9-a780-63e19e4f4d89";

function withSessionStorage(context: TestContext, shouldStore = () => true) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, "window");
  const values = new Map<string, string>();
  const shared = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => shared.get(key) ?? null,
        setItem: (key: string, value: string) => shared.set(key, value),
        removeItem: (key: string) => shared.delete(key)
      },
      sessionStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => {
          if (shouldStore()) values.set(key, value);
        }
      }
    }
  });
  context.after(() => {
    if (descriptor) Object.defineProperty(globalThis, "window", descriptor);
    else Reflect.deleteProperty(globalThis, "window");
  });
  return values;
}

test("payment retries retain the attempt key for one shopper and exact payload across page loads", async (context) => {
  const stored = withSessionStorage(context);
  const first = await preparePaymentAttempt(request, "alpha", "before-payment");
  const retry = await preparePaymentAttempt(structuredClone(request), "alpha", "before-payment");
  assert.match(first.idempotencyKey, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(retry.idempotencyKey, first.idempotencyKey);
  assert.notEqual((await preparePaymentAttempt(request, "beta", "before-payment")).idempotencyKey, first.idempotencyKey);
  assert.notEqual((await preparePaymentAttempt(request, undefined, "before-payment")).idempotencyKey, first.idempotencyKey);

  const changed = { ...request, lines: [{ slug: "fixture", quantity: 2 }] };
  assert.notEqual((await preparePaymentAttempt(changed, "alpha", "before-payment")).idempotencyKey, first.idempotencyKey);
  assert.doesNotMatch([...stored.values()].join(" "), /Fixture Buyer|buyer@example.test|12 Example Place|Doorbell/);
});

test("provider returns require the original shopper and exact attempt, and terminal attempts rotate their retry key", async (context) => {
  withSessionStorage(context);
  const attempt = await preparePaymentAttempt(request, "alpha", "before-payment");
  bindPaymentAttempt("alpha", attempt, attemptId);
  assert.equal(readPaymentAttempt("alpha", attemptId)?.idempotencyKey, attempt.idempotencyKey);
  assert.equal(readPaymentAttempt("alpha", attemptId)?.cartUpdatedAt, "before-payment");
  assert.equal(readPaymentAttempt("alpha", "forged"), undefined);
  assert.equal(readPaymentAttempt("beta", attemptId), undefined);
  assert.equal(readPaymentAttempt(undefined, attemptId), undefined);
  assert.equal(paymentStatusPath(attemptId), `/checkout/complete?attempt=${attemptId}`);

  settlePaymentAttempt("alpha", attemptId);
  assert.equal(readPaymentAttempt("alpha", attemptId)?.idempotencyKey, attempt.idempotencyKey, "return page refresh still works");
  assert.notEqual((await preparePaymentAttempt(request, "alpha", "new-checkout")).idempotencyKey, attempt.idempotencyKey);
});

test("starting and settling payments out of order keeps each return binding and the latest retry", async (context) => {
  withSessionStorage(context);
  const first = await preparePaymentAttempt(request, "alpha", "first-cart");
  bindPaymentAttempt("alpha", first, attemptId);

  const changed = { ...request, lines: [{ slug: "fixture", quantity: 3 }] };
  const second = await preparePaymentAttempt(changed, "alpha", "second-cart");
  assert.equal(readPaymentAttempt("alpha", attemptId)?.cartUpdatedAt, "first-cart");

  settlePaymentAttempt("alpha", attemptId);
  assert.equal((await preparePaymentAttempt(changed, "alpha", "second-cart")).idempotencyKey, second.idempotencyKey);

  const secondId = "9ae72efd-b211-4e4f-bffd-002f98e7bcd8";
  bindPaymentAttempt("alpha", second, secondId);
  assert.equal(readPaymentAttempt("alpha")?.attemptId, secondId);
  assert.equal(readPaymentAttempt("alpha", attemptId)?.idempotencyKey, first.idempotencyKey);
});

test("hosted checkout requires a persisted key before the payment API is called, and a persisted binding before redirect", async (context) => {
  let shouldStore = false;
  withSessionStorage(context, () => shouldStore);
  await assert.rejects(preparePaymentAttempt(request, undefined, "before-payment"), /enable session storage/i);

  shouldStore = true;
  const attempt = await preparePaymentAttempt(request, undefined, "before-payment");
  shouldStore = false;
  assert.throws(() => bindPaymentAttempt(undefined, attempt, attemptId), /enable session storage/i);
  assert.equal(readPaymentAttempt(undefined, attemptId), undefined);
});

test("provider navigation only accepts absolute HTTPS URLs without credentials", () => {
  assert.equal(safePaymentRedirect("https://payments.example.test/checkout/a?session=b"), "https://payments.example.test/checkout/a?session=b");
  for (const blocked of [
    undefined, "", " javascript:alert(1)", "javascript:alert(1)", "//payments.example.test/a",
    "http://payments.example.test/a", "https://user:secret@payments.example.test/a",
    "https:\\payments.example.test/a", "https://p\nayments.example.test/", "https://"
  ]) {
    assert.equal(safePaymentRedirect(blocked), undefined);
  }
});

test("rejected cart reservations clear the warning while provider conflicts keep it", async (context) => {
  withSessionStorage(context);
  const attempt = await preparePaymentAttempt(request, "member", "cart");
  for (const code of ["cart_changed", "payment_conflict"]) {
    await assert.rejects(startBoundCheckout(async () => {
      throw new ApiRequestError("api", code, "Rejected", 409);
    }, request, attempt), { code });
    assert.equal(Boolean(outstandingMarker()), code === "payment_conflict");
    assert.equal(Boolean(paymentWarning("member")), code === "payment_conflict");
  }
});

test("lost creation on last stock reuses the frozen request and can recover a status reference", async (context) => {
  withSessionStorage(context);
  cartStore.clear();
  cartStore.add("fixture");
  const first = await preparePaymentAttempt(request, undefined, cartStore.getState().updatedAt);
  const calls: string[] = [];
  const start: Parameters<typeof startBoundCheckout>[0] = async (_path, options) => {
    calls.push(new Headers(options?.headers).get("Idempotency-Key")!);
    if (calls.length === 1) throw new ApiRequestError("network", "lost", "Lost response");
    throw new ApiRequestError("api", "payment_reconciliation_required", "Reconcile", 409, { attemptId });
  };
  await assert.rejects(startBoundCheckout(start, request, first), { code: "lost" });
  cartStore.remove("fixture");
  cartStore.add("fixture");
  const retry = await preparePaymentAttempt(request, undefined, cartStore.getState().updatedAt);
  assert.deepEqual(retry, JSON.parse(JSON.stringify(first)));
  assert.deepEqual(await startBoundCheckout(start, request, retry), { payment: { attemptId, status: "pending" } });
  assert.deepEqual(calls, [first.idempotencyKey, first.idempotencyKey]);
  bindPaymentAttempt(undefined, retry, attemptId);
  assert.equal(await reconcilePurchase(retry.snapshot!), "review");
  assert.deepEqual(cartStore.getState().lines, request.lines, "a re-added unit survives");
});

test("only unchanged paid lines are removed and a replay never takes a newer add or discount", async (context) => {
  withSessionStorage(context);
  cartStore.clear();
  cartStore.add("fixture");
  cartStore.add("second", 2);
  const before = cartStore.getState();
  const { snapshot } = await preparePaymentAttempt({ ...request, lines: before.lines }, undefined, before.updatedAt);
  cartStore.setQuantity("second", 3);
  cartStore.add("new");
  cartStore.setDiscountCode("LATER");
  assert.ok(snapshot);
  assert.equal(await reconcilePurchase(snapshot), "review");
  assert.deepEqual(cartStore.getState().lines, [{ slug: "second", quantity: 3 }, { slug: "new", quantity: 1 }]);
  assert.equal(cartStore.getState().discountCode, "LATER");
  cartStore.add("fixture");
  assert.equal(await reconcilePurchase(snapshot), "review");
  assert.equal(cartStore.getState().lines.length, 3);
  const changedProduct = { ...before, lines: [{ slug: "fixture", quantity: 1, sku: "NEW" }] };
  assert.deepEqual(remainingPurchase(snapshot, changedProduct, () => snapshot.lines[0].revision), {
    lines: changedProduct.lines, review: true
  });
});

test("a replaced payment stays readable without blocking the new one or clearing its marker", async (context) => {
  withSessionStorage(context);
  const start: Parameters<typeof startBoundCheckout>[0] = async () => { throw new ApiRequestError("timeout", "timeout", "Timeout"); };
  const first = await preparePaymentAttempt(request, "member", "cart1");
  await assert.rejects(startBoundCheckout(start, request, first));
  bindPaymentAttempt("member", first, attemptId);
  assert.deepEqual(Object.keys(JSON.parse(outstandingMarker()!)), ["startedAt", "updatedAt"]);
  assert.equal(paymentWarning("member"), undefined);
  assert.equal(paymentWarning("someone-else"), "other");
  assert.equal(replacePaymentAttempt("member", attemptId), true);
  assert.equal(outstandingPayment("member"), undefined);
  assert.equal(readPaymentAttempt("member", attemptId)?.replaced, true);
  const next = await preparePaymentAttempt(request, "member", "cart2");
  assert.notEqual(first.idempotencyKey, next.idempotencyKey);
  await assert.rejects(startBoundCheckout(start, request, next));
  const second = crypto.randomUUID();
  bindPaymentAttempt("member", next, second);
  settlePaymentAttempt("member", attemptId, "review");
  assert.equal(outstandingPayment("member")?.attemptId, second);
  assert.equal(paymentWarning(undefined), "other");
  settlePaymentAttempt("member", second, "retry");
  assert.equal(outstandingMarker(), undefined);
  assert.equal(outstandingPayment("member")?.cleanup, "retry");
  settlePaymentAttempt("member", second, "updated");
  assert.equal(outstandingPayment("member"), undefined);
});

test("temporary status failures back off, and neither a flaky nor a slow provider polls forever", () => {
  assert.deepEqual([0, 1, 2, 3, 4].map((failures) => nextCheckDelay(failures + 1, failures)),
    [2500, 2500, 5000, 10000, undefined]);
  assert.equal(nextCheckDelay(10, 0), undefined);
});

test("a stale marker does not hold another tab open, and a stale binding cannot disclose a receipt", async (context) => {
  withSessionStorage(context);
  let now = Date.now();
  context.mock.method(Date, "now", () => now);
  const attempt = await preparePaymentAttempt(request, undefined, "stale");
  await assert.rejects(startBoundCheckout(async () => { throw new ApiRequestError("timeout", "timeout", "Timeout"); }, request, attempt));
  bindPaymentAttempt(undefined, attempt, attemptId);
  assert.ok(outstandingMarker());
  now += 45 * 60_000;
  assert.equal(outstandingMarker(), undefined);
  assert.equal(readPaymentAttempt(undefined, attemptId)?.attemptId, attemptId);
  now += 7 * 24 * 60 * 60_000;
  assert.equal(readPaymentAttempt(undefined, attemptId), undefined);
  assert.notEqual((await preparePaymentAttempt(request, undefined, "new")).idempotencyKey, attempt.idempotencyKey);
});

test("consent conflicts and malformed recovery replies never expose a key or internal errors", async (context) => {
  withSessionStorage(context);
  const attempt = await preparePaymentAttempt(request, undefined, "cart");
  const reject = (code: string) => startBoundCheckout(async () => {
    throw new ApiRequestError("api", code, "Technical diagnostic", 409, { attemptId: "invalid" });
  }, request, attempt);
  await assert.rejects(reject("idempotency_conflict"), { message: "Your details changed. Check your previous payment before trying again." });
  await assert.rejects(reject("payment_reconciliation_required"), {
    message: "Please don’t pay again. Contact support to check whether your payment started."
  });
  assert.equal(outstandingPayment(undefined), undefined);
});

test("a storage failure after an accepted start retries only the binding and warns the original tab accurately", async (context) => {
  let writable = true;
  withSessionStorage(context, () => writable);
  const attempt = await preparePaymentAttempt(request, undefined, "cart");
  let starts = 0;
  const response = await startBoundCheckout(async <T>() => {
    starts++;
    return { payment: { attemptId, status: "pending", redirectUrl: "https://payments.example.test/session" } } as T;
  }, request, attempt);
  assert.ok("payment" in response);
  writable = false;
  const retry = () => bindPaymentAttempt(undefined, attempt, response.payment.attemptId);
  assert.throws(retry, PaymentBindingError);
  assert.equal(paymentWarning(undefined), "here");
  assert.equal(outstandingPayment(undefined), undefined);
  assert.equal(paymentWarning("different-member"), "other");
  writable = true;
  retry();
  assert.equal(outstandingPayment(undefined)?.attemptId, attemptId);
  assert.equal(paymentWarning(undefined), undefined);
  assert.equal(starts, 1);
});

test("retrying an accepted payment after a failed storage readback retains one member binding", async (context) => {
  withSessionStorage(context);
  let now = Date.now();
  context.mock.method(Date, "now", () => now);
  const attempt = await preparePaymentAttempt(request, "buyer", "cart");
  const response = await startBoundCheckout(async <T>() => (
    { payment: { attemptId, status: "pending" } } as T
  ), request, attempt);
  assert.ok("payment" in response);
  const bind = () => bindPaymentAttempt("buyer", attempt, response.payment.attemptId);

  // The browser stored the binding, but its immediate verification failed.
  const storage = window.sessionStorage;
  const read = storage.getItem;
  storage.getItem = (key) => {
    const value = read(key);
    if (value?.includes(attemptId)) throw new Error("Session storage unavailable");
    return value;
  };
  assert.throws(bind, PaymentBindingError);
  storage.getItem = read;

  const original = outstandingPayment("buyer");
  assert.equal(original?.idempotencyKey, attempt.idempotencyKey);
  now += 30_000;
  bind();
  assert.deepEqual(outstandingPayment("buyer"), original);
  assert.equal(readPaymentAttempt("another-buyer", attemptId), undefined);
  settlePaymentAttempt("buyer", attemptId);
  assert.equal(outstandingPayment("buyer"), undefined, "one settlement clears the only binding");
  assert.equal(outstandingMarker(), undefined);
});

test("a rotated credential directs the bound buyer to status, but a rejected delivery policy clears its marker", async (context) => {
  withSessionStorage(context);
  const attempt = await preparePaymentAttempt(request, "buyer", "cart");
  const rotated = await startBoundCheckout(async () => {
    throw new ApiRequestError("api", "payment_credentials_changed", "Private diagnostic", 409, { attemptId });
  }, request, attempt);
  assert.deepEqual(rotated, { payment: { attemptId, status: "pending" } });
  assert.ok(outstandingMarker());
  const other = await preparePaymentAttempt({ ...request, notes: "Other" }, "buyer", "changed");
  await assert.rejects(startBoundCheckout(async () => {
    throw new ApiRequestError("api", "fulfillment_changed", "Review delivery", 409);
  }, request, other), { code: "fulfillment_changed" });
  assert.equal(outstandingMarker(), undefined);
});
