import assert from "node:assert/strict";
import test from "node:test";
import { cn } from "../src/lib/class-names";
import { cv } from "../src/lib/component-variants";

test("class merging keeps the named type scale separate from color", () => {
  assert.equal(cn("text-h2 text-ink", "text-muted"), "text-h2 text-muted");
});

test("local variant styles retain defaults, explicit selections and caller order", () => {
  const style = cv({
    base: ["rounded-control"],
    variants: { tone: { default: ["bg-ink"], accent: ["bg-block"] }, size: { small: ["p-sm"], large: ["p-lg"] } },
    defaultVariants: { tone: "default", size: "small" }
  });
  assert.equal(style(), "rounded-control bg-ink p-sm");
  assert.equal(style({ tone: "accent", className: "text-body" }), "rounded-control bg-block p-sm text-body");
});
