import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { patientFetch } from "../src/content/patient-fetch";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

/** Answer with these in turn, and count the requests. */
function answers(...list: (number | Error)[]) {
  const asked = { times: 0 };
  globalThis.fetch = async () => {
    asked.times += 1;
    const next = list.shift()!;
    if (next instanceof Error) throw next;
    return new Response("{}", { status: next });
  };
  return asked;
}

test("a lost connection or a busy server is asked again", async () => {
  const asked = answers(new TypeError("fetch failed"), 503, 200);
  assert.equal((await patientFetch([0, 0, 0])("https://api.example.org")).status, 200);
  assert.equal(asked.times, 3);
});

test("it gives up in the end, and says what went wrong", async () => {
  answers(503, 503);
  assert.equal((await patientFetch([0])("https://api.example.org")).status, 503);
  answers(new TypeError("fetch failed"), new TypeError("fetch failed"));
  await assert.rejects(patientFetch([0])("https://api.example.org"), /fetch failed/);
});

for (const status of [200, 401, 404, 500]) {
  test(`a real answer (${status}) isn't asked for twice`, async () => {
    const asked = answers(status);
    assert.equal((await patientFetch([0])("https://api.example.org")).status, status);
    assert.equal(asked.times, 1);
  });
}

test("it stops once the reader has given up", async () => {
  const asked = answers(503, 200);
  const signal = AbortSignal.abort(new Error("too late"));
  await assert.rejects(patientFetch([0])("https://api.example.org", { signal }), /too late/);
  assert.equal(asked.times, 1);
});
