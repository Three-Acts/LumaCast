import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { text } from "node:stream/consumers";
import test from "node:test";
import {
  createPaymentsHandler, definePayments, paymentNoticePath, paymentSignatureHeader, signPaymentMessage,
  verifyPaymentMessage, websitePaymentPaths
} from "@three-acts/sdk/payments";
import { stripe } from "../src/payments/stripe";

const siteSecret = "p".repeat(64);
const site = "example/launch";
const attemptId = "5f0c1f0e-3c5b-4a53-9f0b-0d7f5c1b2a34";
const reference = "cs_test_example";
const refundReference = "re_example";
const intent = "pi_example";
const webhookSecret = "whsec_example_only";
const seconds = () => Math.floor(Date.now() / 1000);

type Handler = (request: Request) => Promise<Response>;

/** Asks the website as the API does, and accepts only a reply signed for this request. */
async function ask(handle: Handler, action: "describe" | "start" | "retrieve" | "find", input: object = {}) {
  const path = websitePaymentPaths[action];
  const body = JSON.stringify(input);
  const request = await signPaymentMessage(siteSecret, { kind: "api", path, site, body });
  const response = await handle(new Request(`https://shop.example.test${path}`, { method: "POST", body, headers: { [paymentSignatureHeader]: request } }));
  const reply = await response.text();
  const signature = response.headers.get(paymentSignatureHeader) ?? undefined;
  assert.ok(await verifyPaymentMessage(siteSecret, { kind: "reply", request, status: response.status, site, body: reply }, signature), `${action} is signed`);
  return { status: response.status, reply: JSON.parse(reply) };
}

function deliver(handle: Handler, event: object, secret = webhookSecret) {
  const body = JSON.stringify(event, null, 2) + "\n";
  const signature = `t=${seconds()},v1=${createHmac("sha256", secret).update(`${seconds()}.${body}`).digest("hex")}`;
  return handle(new Request("https://shop.example.test/api/payments/webhook", { method: "POST", body, headers: { "Stripe-Signature": signature } }));
}

test("a website without a provider or its keys takes no payments", async () => {
  const logs: string[] = [];
  const env = { PAYMENT_SITE_SECRET: siteSecret, PUBLIC_WORKSPACE: "example", PUBLIC_SITE: "launch", API_ORIGIN: "https://api.example.test" };
  const handle = createPaymentsHandler(undefined, env, { log: (line) => logs.push(line), fetch: async () => assert.fail("nothing may be sent") });
  for (const action of ["describe", "start", "retrieve", "find"] as const) {
    assert.deepEqual(await ask(handle, action), { status: 503, reply: { error: { code: "payments_off" } } });
  }
  assert.equal((await deliver(handle, { object: "event" })).status, 503);

  const { default: route } = await import("../api/payments/[action]");
  const response = await route.fetch(new Request("https://shop.example.test/api/payments/describe", { method: "POST", body: "{}" }));
  assert.deepEqual([response.status, await response.json()], [503, { error: { code: "payments_off" } }]);
  assert.deepEqual(logs, []);
});

test("Stripe works from a shopper's checkout to a refund, with a notice that only carries IDs", async (t) => {
  const notices: unknown[] = [];
  let accepts = true;
  const api = createServer(async (request, response) => {
    const body = await text(request);
    const signature = request.headers[paymentSignatureHeader];
    const valid = request.method === "POST" && request.url === paymentNoticePath &&
      request.headers["x-workspace"] === "example" && request.headers["x-site"] === "launch" && typeof signature === "string" &&
      await verifyPaymentMessage(siteSecret, { kind: "website", path: paymentNoticePath, site, body }, signature);
    if (valid && accepts) notices.push(JSON.parse(body));
    response.writeHead(!valid ? 401 : accepts ? 200 : 503).end("{}");
  }).listen(0, "127.0.0.1");
  await once(api, "listening");
  t.after(() => api.close());

  // Stripe's side. Everything else goes to the API above.
  const session: Record<string, unknown> = {
    id: reference, object: "checkout.session", mode: "payment", livemode: false, created: seconds(), status: "open", payment_status: "unpaid",
    metadata: { three_acts_attempt_id: attemptId, three_acts_site_key: site }, amount_total: 12_500, currency: "zar", payment_intent: null,
    url: `https://checkout.stripe.com/c/pay/${reference}`
  };
  const refund = { id: refundReference, object: "refund", status: "succeeded", amount: 2_500, currency: "zar", payment_intent: intent };
  const send = globalThis.fetch;
  t.mock.method(globalThis, "fetch", async (input: string | URL | Request, options?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : input);
    if (url.origin !== "https://api.stripe.com") {
      assert.equal(url.hostname, "127.0.0.1", "nothing may leave this computer");
      return send(input, options);
    }
    if (url.pathname === `/v1/refunds/${refundReference}`) return Response.json(refund);
    if (url.pathname === `/v1/checkout/sessions/${reference}` || options?.method === "POST") return Response.json(session);
    assert.equal(url.pathname, "/v1/checkout/sessions");
    return Response.json({ object: "list", data: [session], has_more: false });
  });

  const logs: string[] = [];
  const handle = createPaymentsHandler(definePayments(stripe), {
    PAYMENT_SITE_SECRET: siteSecret, PUBLIC_WORKSPACE: "example", PUBLIC_SITE: "launch", PAYMENT_MODE: "test",
    API_ORIGIN: `http://127.0.0.1:${(api.address() as AddressInfo).port}`,
    STRIPE_SECRET_KEY: "sk_test_example_only", STRIPE_WEBHOOK_SECRET: webhookSecret
  }, { log: (line) => logs.push(line) });

  const { reply: description } = await ask(handle, "describe");
  const { provider, mode, fingerprint } = description;
  assert.deepEqual([provider, mode, description.methods], ["stripe", "test", ["card"]]);
  assert.ok(!JSON.stringify(description).includes("example_only"));

  const account = { provider, mode, fingerprint };
  const order = {
    account, attemptId, paymentMethod: "card", email: "shopper@example.test", currency: "zar", amountMinor: 12_500, expiresAt: seconds() + 1_800,
    successUrl: "https://shop.example.test/checkout/success", cancelUrl: "https://shop.example.test/checkout"
  };
  const payment = { attemptId, reference, amountMinor: 12_500, currency: "zar" };
  assert.deepEqual(await ask(handle, "start", order), { status: 200, reply: { account, payment: { ...payment, status: "pending", redirectUrl: session.url } } });
  assert.equal((await ask(handle, "start", { ...order, account: { ...account, fingerprint: "other" } })).status, 409);

  Object.assign(session, { status: "complete", payment_status: "paid", payment_intent: intent, url: null });
  const completed = { object: "event", livemode: false, type: "checkout.session.completed", data: { object: session } };
  assert.equal((await deliver(handle, completed, "whsec_someone_else")).status, 400);
  accepts = false;
  assert.equal((await deliver(handle, completed)).status, 503, "Stripe sends it again");
  assert.deepEqual(notices, []);
  accepts = true;
  assert.equal((await deliver(handle, completed)).status, 200);
  assert.equal((await deliver(handle, { ...completed, type: "customer.created" })).status, 200);
  assert.deepEqual(notices, [{ attemptId, reference }]);

  const paid = { account, payment: { ...payment, status: "paid" } };
  assert.deepEqual((await ask(handle, "retrieve", { attemptId, reference })).reply, paid);
  assert.deepEqual((await ask(handle, "find", { attemptId, createdAfter: seconds() - 60, createdBefore: seconds() + 60 })).reply, paid);

  assert.equal((await deliver(handle, { ...completed, type: "refund.updated", data: { object: refund } })).status, 200);
  assert.deepEqual(notices[1], { attemptId, reference, refundReference });
  assert.deepEqual((await ask(handle, "retrieve", { attemptId, reference, refundReference })).reply,
    { ...paid, refund: { reference: refundReference, amountMinor: 2_500, status: "succeeded" } });
  assert.ok(logs.length && !/example_only|pppp/.test(logs.join()), "logs hold no secret");
});
