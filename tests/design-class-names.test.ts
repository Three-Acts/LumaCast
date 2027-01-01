import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { cn } from "../src/lib/class-names";
import { cv } from "../src/lib/component-variants";

test("class merging keeps the named type scale separate from color", () => {
  assert.equal(cn("text-h2 text-ink", "text-muted"), "text-h2 text-muted");
});

test("the last of two classes wins for every name in the theme", async () => {
  const theme = await readFile(new URL("../src/theme.css", import.meta.url), "utf8");
  for (const [scale, utility] of [["container", "max-w"], ["spacing", "p"], ["text", "text"], ["tracking", "tracking"]]) {
    const names = [...theme.matchAll(new RegExp(`^  --${scale}-([a-z0-9]+(?:-[a-z0-9]+)*):`, "gm"))].map(([, name]) => `${utility}-${name}`);
    assert.ok(names.length > 1, `No ${scale} names found.`);
    for (const name of names) assert.equal(cn(names.find((other) => other !== name), "text-ink", name), `text-ink ${name}`);
  }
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
