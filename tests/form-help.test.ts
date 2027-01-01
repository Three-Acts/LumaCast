import assert from "node:assert/strict";
import { test } from "node:test";
import { noScriptHelp, stalledHelp } from "../src/lib/form-help";

test("form help reads as a sentence with and without a contact email", () => {
  assert.equal(noScriptHelp("hello@example.com"), "Sending this form needs JavaScript. Email hello@example.com instead.");
  assert.equal(noScriptHelp(""), "Sending this form needs JavaScript. Turn it on, then reload this page.");
  assert.equal(stalledHelp("hello@example.com"), "This form hasn’t loaded. Reload the page, or email hello@example.com instead.");
  assert.equal(stalledHelp(""), "This form hasn’t loaded. Reload the page to try again.");
});
