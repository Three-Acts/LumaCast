import assert from "node:assert/strict";
import test from "node:test";
import { addRejectionMessage, unitLimit, fullCartMessage, lineLimitMessage } from "../src/components/checkout/cart-limits";

test("tracked limits, empty and preorder units are independent", () => {
  const tracked = { availability: "in_stock" } as const;
  assert.equal(unitLimit({ ...tracked, inventory: 0 }), 0);
  assert.equal(unitLimit({ ...tracked, inventory: 1 }), 1);
  assert.equal(unitLimit({ ...tracked, inventory: 150 }), 99);
  assert.equal(unitLimit({ availability: "preorder", inventory: 0 }), 99);
  assert.equal(unitLimit({ availability: "out_of_stock", inventory: 50 }), 0);
});

test("cart notices describe the actual count", () => {
  const message = (inventory: number) => fullCartMessage({ availability: "low_stock", inventory });
  assert.equal(message(1), "The last available unit is in your cart.");
  assert.equal(message(2), "Both available units are in your cart.");
  assert.equal(message(3), "All 3 available units are in your cart.");
  assert.equal(message(100), "You’ve reached the limit of 99 per order.");
});

test("a rejected add explains the recovery action without duplicating a browser conflict notice", () => {
  assert.match(addRejectionMessage("conflict", "temporary", "member"), /saved cart notice above/);
  assert.match(addRejectionMessage("conflict", "saved", "browser"), /Review it/);
  assert.equal(addRejectionMessage("conflict", "conflict", "browser"), "");
  assert.equal(addRejectionMessage("line-limit", "saved", "member"), lineLimitMessage);
  assert.match(lineLimitMessage, /50 different items/);
});
