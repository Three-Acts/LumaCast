import assert from "node:assert/strict";
import test from "node:test";
import { isClosedBuild, productionOrigin } from "../src/content/indexing";

test("staging opens to search engines only on an explicit setting, and never for a draft or preview", () => {
  const on = { allowStagingIndexing: true };
  assert.equal(isClosedBuild({}, undefined), false);
  assert.equal(isClosedBuild({ staging: true }, on), false);
  for (const settings of [undefined, {}, { allowStagingIndexing: false }, { allowStagingIndexing: "true" }]) {
    assert.equal(isClosedBuild({ staging: true }, settings), true);
  }
  assert.equal(isClosedBuild({ staging: true, preview: true }, on), true);
  assert.equal(isClosedBuild({ draft: true }, on), true);
});

test("a missing or unusable production address leaves canonical links on the build's own address", () => {
  assert.equal(productionOrigin("https://brand.example/"), "https://brand.example");
  for (const value of [undefined, null, "", "brand.example", "javascript:alert(1)", 4]) assert.equal(productionOrigin(value), undefined);
});
