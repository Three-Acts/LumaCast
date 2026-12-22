import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { files, mediaUrl } from "../src/luma/media-url";

const origin = "https://lumacast-assets.threeacts.dev";

test("every LumaCast image has a paired theme variant in the site's Cloudflare library", () => {
  assert.equal(existsSync("public/media"), false);
  assert.ok(Object.keys(files).length >= 92);
  assert.equal(new Set(Object.values(files)).size, Object.keys(files).length);
  for (const [name, path] of Object.entries(files)) {
    assert.match(name, /^[a-z0-9-]+-(dark|light)\.(svg|webp)$/);
    const other = name.replace(/-(light|dark)\./, (_, theme) => theme === "light" ? "-dark." : "-light.");
    assert.ok(Object.hasOwn(files, other), other);
    const [stem, ext] = name.split(".");
    assert.match(path, /^media\/[a-z0-9-]+_[a-f0-9-]{36}\.(svg|webp)$/);
    assert.ok(path.startsWith("media/" + stem + "_") && path.endsWith("." + ext));
    assert.equal(mediaUrl(name, origin), origin + "/" + path);
  }
  assert.throws(() => mediaUrl("missing.svg", origin), /Unknown LumaCast image/);
  assert.equal(mediaUrl("logo-light.svg", ""), "data:,");
});

test("previously shared media URLs redirect to the exact Cloudflare objects", async (t) => {
  const previous = process.env.PUBLIC_MEDIA_ORIGIN;
  process.env.PUBLIC_MEDIA_ORIGIN = origin;
  t.after(() => {
    if (previous === undefined) delete process.env.PUBLIC_MEDIA_ORIGIN;
    else process.env.PUBLIC_MEDIA_ORIGIN = previous;
  });
  const { config } = await import("../vercel.ts");
  for (const name of Object.keys(files)) {
    const rule = config.redirects?.find(candidate => candidate.source === "/media/" + name);
    assert.equal(rule?.destination, mediaUrl(name, origin));
  }
});
