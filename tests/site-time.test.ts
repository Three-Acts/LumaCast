import assert from "node:assert/strict";
import test from "node:test";
import { formatDate, formatDateTime, knownTimeZone, withSiteOffset } from "../src/lib/format";

// 19:30 typed in Source by a business in Johannesburg, and just after midnight there.
const evening = "2027-02-01T17:30:00.000Z";
const early = "2027-01-31T22:30:00.000Z";

test("a page shows the time that was typed, on the site's clock", (t) => {
  const device = process.env.TZ;
  t.after(() => { if (device === undefined) delete process.env.TZ; else process.env.TZ = device; });
  for (const visitor of ["UTC", "America/Los_Angeles", "Asia/Tokyo"]) {
    process.env.TZ = visitor;
    assert.match(formatDateTime(evening, "en-ZA", "Africa/Johannesburg"), /^0?1 February 2027.*19:30$/);
    assert.equal(formatDate(early, "en-US", "Africa/Johannesburg"), "February 1, 2027");
    assert.equal(formatDate(early, "en-US", "America/New_York"), "January 31, 2027");
    // A site without a time zone is on UTC.
    assert.equal(formatDate(early, "en-US"), "January 31, 2027");
  }
});

test("search engines read the same day as the page, at the same moment", () => {
  for (const [zone, written] of [
    ["Africa/Johannesburg", "2027-02-01T00:30:00+02:00"], ["America/New_York", "2027-01-31T17:30:00-05:00"], ["Asia/Kathmandu", "2027-02-01T04:15:00+05:45"]
  ] as const) {
    assert.equal(withSiteOffset(early, zone), written);
    assert.equal(Date.parse(written), Date.parse(early));
  }
  assert.equal(withSiteOffset("2027-07-01T00:00:00.000Z", "Europe/London"), "2027-07-01T01:00:00+01:00");
  assert.equal(withSiteOffset("2027-01-01T00:00:00.000Z", "Europe/London"), "2027-01-01T00:00:00.000Z");
  assert.equal(withSiteOffset(early), early);
  assert.equal(withSiteOffset(""), "");
});

test("a time zone nobody knows falls back to UTC instead of breaking the page", () => {
  assert.equal(knownTimeZone("Africa/Johannesburg"), "Africa/Johannesburg");
  assert.equal(knownTimeZone("Mars/Base"), "UTC");
  assert.equal(knownTimeZone(), "UTC");
});
