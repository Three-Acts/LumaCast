import assert from "node:assert/strict";
import test from "node:test";
import { configureSiteCapabilities, getOptionalRoutes } from "../src/site-capabilities";

test("the local training page requires an exact site opt-in and a live auth route", () => {
  const auth = configureSiteCapabilities(["auth"], "Portal");
  const base = { PUBLIC_WORKSPACE: "cedar", PUBLIC_SITE: "portal", API_ORIGIN: "http://localhost:3000" };
  const pilot = { ...base, TRAINING_PILOT: "cedar/portal" };
  const hasTraining = (env: Record<string, string | undefined>, profile = auth) =>
    getOptionalRoutes(profile, env).some(([path]) => path === "/training");
  assert.equal(hasTraining(base), false);
  assert.equal(hasTraining(pilot), true);
  assert.equal(hasTraining(pilot, configureSiteCapabilities(["forms"], "Public")), false);
  for (const override of [
    { PUBLIC_WORKSPACE: "pine" }, { PUBLIC_SITE: "sibling" }, { API_ORIGIN: "" },
    { VERCEL_ENV: "preview" }, { VERCEL: "1" }, { THREE_ACTS_RELEASE: "1" }, { CONTENT_SOURCE: "draft" }, { CONTENT_SOURCE: "staging" }
  ]) {
    assert.equal(hasTraining({ ...pilot, ...override }), false);
  }
});
