import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { readReviewReceipt, reviewReceiptKey, saveReviewReceipt } from "../src/components/shop/review-receipt";

function withStorage(t: TestContext, sessionStorage: Partial<Storage>) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { configurable: true, value: { sessionStorage } });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, "window", previous);
    else Reflect.deleteProperty(globalThis, "window");
  });
}

test("a tab remembers just the submission ID and time for this product and reviewer, until dismissal or approval", (t) => {
  const records = new Map<string, string>();
  withStorage(t, {
    setItem: (key, value) => records.set(key, value),
    getItem: (key) => records.get(key) ?? null,
    removeItem: (key) => records.delete(key)
  });
  const key = reviewReceiptKey("linen", "shopper");
  t.mock.method(Date, "now", () => 1000);
  saveReviewReceipt(key, "submission");
  assert.deepEqual(JSON.parse(records.get(key)!), { id: "submission", createdAt: 1000 });
  assert.deepEqual(readReviewReceipt(key), { id: "submission", createdAt: 1000 });
  assert.equal(readReviewReceipt(reviewReceiptKey("linen", null)), null);
  assert.equal(readReviewReceipt(reviewReceiptKey("linen", "other")), null);
  assert.equal(readReviewReceipt(reviewReceiptKey("cotton", "shopper")), null);
  saveReviewReceipt(key, null);
  assert.equal(records.size, 0);
});

test("a receipt expires after 24 hours and ignores invalid or future dates", (t) => {
  let now = 1000;
  t.mock.method(Date, "now", () => now);
  let stored: string | null = null;
  withStorage(t, {
    getItem: () => stored,
    setItem: (_, value) => { stored = value; },
    removeItem: () => { stored = null; }
  });
  const key = reviewReceiptKey("linen", null);
  saveReviewReceipt(key, "submission");
  now += 24 * 60 * 60 * 1000 - 1;
  assert.equal(readReviewReceipt(key)?.id, "submission");
  now++;
  assert.equal(readReviewReceipt(key), null);
  assert.equal(stored, null);
  for (const raw of ["broken", "null", "{}", JSON.stringify({ id: "submission", createdAt: now + 1 })]) {
    stored = raw;
    assert.equal(readReviewReceipt(key), null);
    assert.equal(stored, null);
  }
});

test("blocked storage cannot turn an accepted review into a submission failure", (t) => {
  const blocked = () => { throw new Error("Storage denied"); };
  withStorage(t, { getItem: blocked, setItem: blocked, removeItem: blocked });
  const key = reviewReceiptKey("linen", null);
  assert.doesNotThrow(() => saveReviewReceipt(key, "submission"));
  assert.equal(readReviewReceipt(key), null);
  assert.doesNotThrow(() => saveReviewReceipt(key, null));
});
