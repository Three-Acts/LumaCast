import assert from "node:assert/strict";
import test from "node:test";
import { shouldCapture } from "../scripts/homepage-thumbnail.mjs";

test("each deployment captures its own homepage and never captures a draft", () => {
  for (const VERCEL_ENV of ["production", "preview"]) {
    for (const CONTENT_SOURCE of ["api", "staging", "mock"]) {
      assert.equal(shouldCapture({ VERCEL_ENV, CONTENT_SOURCE }), true);
    }
    assert.equal(shouldCapture({ VERCEL_ENV, CONTENT_SOURCE: "draft", THREE_ACTS_THUMBNAIL: "1" }), false);
  }
  assert.equal(shouldCapture({}), false);
  assert.equal(shouldCapture({ THREE_ACTS_THUMBNAIL: "1" }), true);
});
