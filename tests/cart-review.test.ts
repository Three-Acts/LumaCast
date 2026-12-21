import assert from "node:assert/strict";
import test from "node:test";
import { cartReview } from "../src/lib/cart-review";

const device = { slug: "guide", title: "Guide", saved: 0, guest: 2, combined: 2 };
const preview = { id: "review", items: [device], omittedCodes: [] };

test("a first sign-in asks to save device items and keeps the choice consistent during a save", () => {
  const copy = cartReview({ state: "review", preview });
  assert.equal(copy?.accept, "Save to account");
  assert.equal(copy?.decline, "Keep on this device");
  assert.match(copy?.alternative ?? "", /Sign out/);
  assert.equal(cartReview({ state: "combining", preview }), copy);
  assert.equal(cartReview({ state: "review", changed: true, preview: {
    ...preview, items: [{ ...device, combined: 1 }]
  } }), copy);
});

test("existing items, replay, blocked carts and omitted codes still get the full comparison", () => {
  for (const override of [
    { items: [{ ...device, saved: 1 }] },
    { items: [{ ...device, alreadyAdded: true }] },
    { items: [] },
    { omittedCodes: ["SAVE"] },
    { blocked: "An option changed" }
  ]) {
    const copy = cartReview({ state: "review", preview: { ...preview, ...override } });
    assert.equal(copy?.accept, "Combine these carts");
    assert.equal(copy?.deviceOnly, false);
  }
  assert.equal(cartReview({ state: "load-error" }), undefined);
});
