import assert from "node:assert/strict";
import test from "node:test";
import { createCustomFormSender } from "../src/lib/custom-form";

test("a site's own form posts without a definition and retries the same enquiry once", async (t) => {
  const calls: { url: string; key: string | null; site: string | null; body: unknown }[] = [];
  let lost = true;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ url, key: headers.get("idempotency-key"), site: headers.get("x-site"), body: JSON.parse(String(init?.body)) });
    assert.equal(headers.has("authorization"), false);
    assert.equal(init?.credentials, "omit");
    if (lost) throw new TypeError("connection lost");
    return Response.json({ ok: true, data: { received: true, submissionId: "s1" } });
  });
  Object.assign(globalThis, { document: { querySelector: () => ({ dataset: { recording: "refused" } }) } });
  t.after(() => Reflect.deleteProperty(globalThis, "document"));
  const send = createCustomFormSender("custom-site-visit", { baseUrl: "https://api.example/api", workspace: "client", site: "studio" });
  const answers = { email: "reader@example.com", fields: { rooms: 3, services: ["paint", "tiles"], urgent: true }, website: "" };
  await assert.rejects(send(answers));
  lost = false;
  const [first, second] = await Promise.all([send({ ...answers }), send({ ...answers })]);
  assert.equal(first.submissionId, "s1");
  assert.equal(second, first);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(({ url }) => url), Array(2).fill("https://api.example/api/forms/submit?analytics=refused"));
  assert.equal(calls[0].site, "studio");
  assert.deepEqual(calls[0].body, { form: "custom-site-visit", ...answers });
  assert.equal(calls[1].key, calls[0].key);
  await send(answers);
  assert.notEqual(calls[2].key, calls[0].key, "a new enquiry after a receipt is recorded separately");
});
