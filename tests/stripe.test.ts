import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { test } from "node:test";
import { createStripe, stripe } from "../src/payments/stripe";

const attemptId = "2aa65b98-e481-4c1d-b34c-4871f95af56e";
const otherAttempt = "3a6cd0b3-25c8-4797-bde9-ce4c04315722";
const site = "workspace-example/main";
const reference = "cs_test_ThreeActsCheckout";
const redirectUrl = `https://checkout.stripe.com/c/pay/${reference}#fixture`;
const secretKey = "sk_test_fixture";
const webhookSecret = "whsec_fixture";
const timestamp = Math.floor(Date.parse("2026-12-11T00:00:00.000Z") / 1000);
const { signal } = new AbortController();
const uncertain = { name: "PaymentProviderError" };
const forged = { name: "InvalidWebhookError" };

const checkout = {
  attemptId,
  paymentMethod: "card" as const,
  email: "customer@example.test",
  currency: "usd",
  amountMinor: 1234,
  expiresAt: timestamp + 30 * 60,
  successUrl: "https://store.example.test/checkout/success?reference={CHECKOUT_SESSION_ID}",
  cancelUrl: "https://store.example.test/checkout"
};

function connect(fetcher: typeof fetch = async () => assert.fail("unexpected Stripe request")) {
  return createStripe({ site, secretKey, webhookSecret, fetch: fetcher, now: () => timestamp * 1000 });
}

function stripeSession(overrides: Record<string, unknown> = {}) {
  return {
    id: reference,
    object: "checkout.session",
    mode: "payment",
    livemode: false,
    created: timestamp,
    status: "open",
    payment_status: "unpaid",
    metadata: { three_acts_attempt_id: attemptId, three_acts_site_key: site },
    amount_total: checkout.amountMinor,
    currency: "usd",
    payment_intent: null,
    url: redirectUrl,
    ...overrides
  };
}

function stripeList(data: unknown[], hasMore: boolean) {
  return { object: "list", url: "/v1/checkout/sessions", data, has_more: hasMore };
}

function event(type: string, object: Record<string, unknown> = stripeSession(), livemode = false): Buffer {
  return Buffer.from(JSON.stringify({ object: "event", livemode, type, data: { object } }, null, 2) + "\n");
}

function sign(raw: Buffer, seconds = timestamp): string {
  return `t=${seconds},v1=${createHmac("sha256", webhookSecret).update(`${seconds}.`).update(raw).digest("hex")}`;
}

function deliver(provider: ReturnType<typeof connect>, raw: Buffer, signature = sign(raw)) {
  return provider.webhook({ body: raw, headers: new Headers({ "stripe-signature": signature }) }, signal);
}

test("Stripe starts and retries one Checkout Session request with the same provider key and price", async () => {
  const requests: RequestInit[] = [];
  const provider = connect(async (input, options) => {
    assert.equal(input, "https://api.stripe.com/v1/checkout/sessions");
    assert.ok(options);
    requests.push(options);
    return Response.json(stripeSession());
  });

  const result = await provider.start(checkout, signal);
  assert.deepEqual(result, { attemptId, reference, status: "pending", amountMinor: 1234, currency: "usd", redirectUrl });
  assert.deepEqual(await provider.start(checkout, signal), result);

  assert.equal(requests.length, 2);
  assert.equal(requests[0].body?.toString(), requests[1].body?.toString());
  for (const request of requests) {
    const headers = new Headers(request.headers);
    assert.equal(headers.get("stripe-version"), "2026-11-18.endive");
    assert.equal(headers.get("authorization"), "Bearer sk_test_fixture");
    assert.equal(headers.get("idempotency-key"), `three-acts-checkout:${attemptId}`);
    assert.equal(request.method, "POST");
    assert.equal(request.redirect, "error");
    assert.equal(request.signal, signal);
    assert.ok(request.body instanceof URLSearchParams);
    assert.equal(request.body.get("ui_mode"), "hosted_page");
    assert.equal(request.body.get("mode"), "payment");
    assert.equal(request.body.get("expires_at"), String(timestamp + 33 * 60), "Stripe wants at least 30 minutes from the moment it gets this");
    assert.equal(request.body.get("payment_method_types[0]"), "card");
    assert.equal(request.body.get("adaptive_pricing[enabled]"), "false");
    assert.equal(request.body.get("line_items[0][price_data][unit_amount]"), "1234");
    assert.equal(request.body.get("line_items[0][price_data][currency]"), "usd");
    assert.equal(request.body.get("metadata[three_acts_attempt_id]"), attemptId);
    assert.equal(request.body.get("metadata[three_acts_site_key]"), site);
    assert.equal(request.body.get("success_url"), checkout.successUrl);
  }
});

test("Stripe takes its mode from the key and names the variable that is wrong", () => {
  assert.equal(connect().mode, "test");
  assert.equal(createStripe({ site, webhookSecret, secretKey: "rk_live_restricted" }).mode, "live");
  assert.notEqual(connect().fingerprint, createStripe({ site, webhookSecret, secretKey: "sk_test_rotated" }).fingerprint);

  const variables: Record<string, string> = { STRIPE_SECRET_KEY: "pk_test_publishable", STRIPE_WEBHOOK_SECRET: webhookSecret };
  const env = { site, secret: (name: string) => variables[name], value: () => undefined };
  const names = (variable: string) => (error: Error) => {
    assert.match(error.message, new RegExp(`Check ${variable} `));
    return !Object.values(variables).some((value) => error.message.includes(value));
  };
  assert.throws(() => stripe(env), names("STRIPE_SECRET_KEY"));
  Object.assign(variables, { STRIPE_SECRET_KEY: secretKey, STRIPE_WEBHOOK_SECRET: "not-a-secret" });
  assert.throws(() => stripe(env), names("STRIPE_WEBHOOK_SECRET"));
});

test("Stripe reads a canonical session by reference and waits for the provider to mark the payment paid", async () => {
  let session: Record<string, unknown> = { status: "open" };
  let calls = 0;
  const provider = connect(async (input, options) => {
    ++calls;
    assert.equal(input, `https://api.stripe.com/v1/checkout/sessions/${reference}`);
    assert.equal(options?.method, "GET");
    assert.equal(new Headers(options?.headers).get("idempotency-key"), null);
    return Response.json(stripeSession(session));
  });
  await assert.rejects(provider.retrieve({ attemptId, reference: "../other-session" }, signal), uncertain);
  assert.equal(calls, 0);
  const retrieve = async () => (await provider.retrieve({ attemptId, reference }, signal)).payment;
  assert.deepEqual(await retrieve(), { attemptId, reference, status: "pending", amountMinor: 1234, currency: "usd", redirectUrl });
  session = { status: "complete", payment_status: "paid", url: null };
  assert.deepEqual(await retrieve(), { attemptId, reference, status: "paid", amountMinor: 1234, currency: "usd" });
  session = { status: "expired", url: null };
  assert.equal((await retrieve()).status, "expired");
  for (session of [
    { status: "expired", payment_status: "paid" }, { status: "open", payment_status: "paid" }, { status: "unknown" },
    { livemode: true }, { mode: "subscription" }, { metadata: {} },
    { metadata: { three_acts_attempt_id: attemptId, three_acts_site_key: "other/main" } }
  ]) await assert.rejects(retrieve(), uncertain);
});

test("Stripe reports a delayed payment that failed as failed", async () => {
  let intent: Record<string, unknown> = {};
  const provider = connect(async (input) => {
    if (String(input).includes("/checkout/")) {
      return Response.json(stripeSession({ status: "complete", url: null, payment_intent: "pi_test" }));
    }
    assert.equal(input, "https://api.stripe.com/v1/payment_intents/pi_test");
    return Response.json({ object: "payment_intent", id: "pi_test", livemode: false, ...intent });
  });
  const expected = { processing: "pending", requires_action: "pending", requires_payment_method: "failed", canceled: "failed" };
  for (const [status, result] of Object.entries(expected)) {
    intent = { status };
    assert.equal((await provider.retrieve({ attemptId, reference }, signal)).payment.status, result);
  }
  for (intent of [{}, { status: "canceled", id: "pi_other" }, { status: "canceled", livemode: true }]) {
    await assert.rejects(provider.retrieve({ attemptId, reference }, signal), uncertain);
  }
});

const lookup = { attemptId, createdAfter: timestamp - 60, createdBefore: timestamp + 600 };

test("Stripe recovery searches a fixed time range through the final page", async () => {
  const requests: URL[] = [];
  const external = stripeSession({ id: "cs_test_external", metadata: {} });
  const anotherSite = stripeSession({
    id: "cs_test_other_site",
    metadata: { three_acts_attempt_id: otherAttempt, three_acts_site_key: "other/main" }
  });
  const paid = stripeSession({ status: "complete", payment_status: "paid", url: null });
  const provider = connect(async (input, options) => {
    const url = new URL(String(input));
    requests.push(url);
    assert.equal(url.origin + url.pathname, "https://api.stripe.com/v1/checkout/sessions");
    assert.equal(url.searchParams.get("limit"), "100");
    assert.equal(url.searchParams.get("created[gte]"), String(lookup.createdAfter));
    assert.equal(url.searchParams.get("created[lte]"), String(lookup.createdBefore));
    assert.equal(options?.method, "GET");
    assert.equal(new Headers(options?.headers).get("authorization"), "Bearer sk_test_fixture");
    assert.equal(new Headers(options?.headers).get("idempotency-key"), null);
    return Response.json(requests.length === 1 ? stripeList([external, anotherSite], true) : stripeList([paid], false));
  });
  assert.deepEqual(await provider.find(lookup, signal), { attemptId, reference, status: "paid", amountMinor: 1234, currency: "usd" });
  assert.deepEqual(requests.map((url) => url.searchParams.get("starting_after")), [null, "cs_test_other_site"]);
});

test("Stripe recovery reports absence only after a complete valid search", async () => {
  const unrelated = stripeSession({ id: "cs_test_external", metadata: null });
  assert.equal(await connect(async () => Response.json(stripeList([unrelated], false))).find(lookup, signal), null);

  const duplicateMatch = stripeSession({ id: "cs_test_second_match" });
  const repeated = stripeSession();
  const unreliable = [
    [{ object: "list", data: [] }],
    [stripeList([], true)],
    [stripeList([stripeSession({ metadata: { three_acts_site_key: site } })], false)],
    [stripeList([stripeSession({ metadata: { three_acts_attempt_id: attemptId, three_acts_site_key: "other/main" } })], false)],
    [stripeList([stripeSession({ created: lookup.createdBefore + 1 })], false)],
    [stripeList([repeated], true), stripeList([repeated], false)],
    [stripeList([repeated], true), stripeList([duplicateMatch], false)],
    [stripeList([repeated], true), null]
  ];
  for (const pages of unreliable) {
    let pageIndex = 0;
    const provider = connect(async () => {
      const page = pages[pageIndex++];
      if (page == null) throw new Error("private network details");
      return Response.json(page);
    });
    await assert.rejects(provider.find(lookup, signal), uncertain);
  }

  let pageCount = 0;
  const incomplete = connect(async () => Response.json(stripeList([stripeSession({ id: `cs_test_${++pageCount}`, metadata: {} })], true)));
  await assert.rejects(incomplete.find(lookup, signal), uncertain);
  assert.equal(pageCount, 10);
});

test("Stripe authenticates the original webhook bytes and accepts multiple signatures during rotation", async () => {
  const provider = connect();
  const paid = event("checkout.session.completed", stripeSession({ status: "complete", payment_status: "paid", url: null }));
  const signature = sign(paid);
  assert.deepEqual(await deliver(provider, paid, `${signature},v1=${"0".repeat(64)}`), { attemptId, reference });
  await assert.rejects(deliver(provider, Buffer.from(paid.toString().trim()), signature), forged);
  await assert.rejects(deliver(provider, paid, sign(paid, timestamp - 301)), forged);
  await assert.rejects(deliver(provider, paid, sign(paid, timestamp + 301)), forged);
  await assert.rejects(deliver(provider, paid, `t=${timestamp},v1=${"1".repeat(64)}`), forged);
  await assert.rejects(deliver(provider, paid, ""), forged);
});

test("Stripe webhooks name this website's payments and never say what happened to them", async () => {
  const provider = connect();
  for (const type of ["completed", "async_payment_succeeded", "async_payment_failed", "expired"]) {
    assert.deepEqual(await deliver(provider, event(`checkout.session.${type}`)), { attemptId, reference });
  }
  assert.equal(await deliver(provider, event("customer.created", {})), null);
  assert.equal(await deliver(provider, event("checkout.session.completed", stripeSession({ metadata: {} }))), null);
  assert.equal(await deliver(provider, event("checkout.session.completed",
    stripeSession({ metadata: { three_acts_attempt_id: otherAttempt, three_acts_site_key: "other/main" } }))), null);
  await assert.rejects(deliver(provider, event("checkout.session.completed", stripeSession(), true)), forged);
});

test("Stripe keeps suspicious or uncertain upstream results from becoming payments", async () => {
  for (const url of ["https://checkout.stripe.com.example.test/redirect", "https://user@checkout.stripe.com/redirect", null]) {
    await assert.rejects(connect(async () => Response.json(stripeSession({ url }))).start(checkout, signal), uncertain);
  }
  const unavailable = connect(async () => new Response("do not disclose provider response", { status: 502 }));
  await assert.rejects(unavailable.start(checkout, signal), { ...uncertain, message: "The payment provider answered with HTTP 502." });
  const offline = connect(async () => { throw new Error("private network details"); });
  await assert.rejects(offline.start(checkout, signal), { ...uncertain, message: "The payment provider gave no usable answer." });
});

const refund = { object: "refund", id: "re_test", amount: 350, currency: "usd", payment_intent: "pi_test", status: "succeeded" };
const paidSession = stripeSession({ status: "complete", payment_status: "paid", payment_intent: "pi_test", url: null });

test("a Stripe refund event leads to the one matching session", async () => {
  let page = stripeList([paidSession], false);
  let requests = 0;
  const provider = connect(async (input) => {
    requests++;
    assert.equal(input, "https://api.stripe.com/v1/checkout/sessions?payment_intent=pi_test&limit=2");
    return Response.json(page);
  });
  const raw = event("refund.created", refund);
  await assert.rejects(deliver(provider, raw, sign(event("other"))), forged);
  assert.equal(await deliver(provider, event("refund.created", { ...refund, payment_intent: null })), null);
  assert.equal(requests, 0);
  for (const type of ["refund.created", "refund.updated", "refund.failed"]) {
    assert.deepEqual(await deliver(provider, event(type, refund)), { attemptId, reference, refundReference: "re_test" });
  }
  for (page of [
    stripeList([paidSession, paidSession], false), stripeList([paidSession], true),
    stripeList([{ ...paidSession, payment_intent: "pi_other" }], false), stripeList([{ ...paidSession, livemode: true }], false)
  ]) await assert.rejects(deliver(provider, raw), uncertain);
  for (page of [stripeList([], false), stripeList([{ ...paidSession, metadata: {} }], false)]) {
    assert.equal(await deliver(provider, raw), null);
  }
});

test("Stripe refunds come from Stripe's own record and must fit the paid session", async () => {
  let session = paidSession;
  let record: Record<string, unknown> = refund;
  const provider = connect(async (input) => {
    if (String(input).includes("/checkout/")) return Response.json(session);
    assert.equal(input, "https://api.stripe.com/v1/refunds/re_test");
    return Response.json(record);
  });
  const retrieve = () => provider.retrieve({ attemptId, reference, refundReference: "re_test" }, signal);
  for (const status of ["succeeded", "failed", "canceled"]) {
    record = { ...refund, status };
    const result = await retrieve();
    assert.equal(result.payment.status, "paid");
    assert.deepEqual(result.refund, { reference: "re_test", amountMinor: 350, status });
  }
  for (const status of ["pending", "requires_action"]) {
    record = { ...refund, status };
    assert.equal((await retrieve()).refund, undefined);
  }
  for (record of [
    { ...refund, id: "re_other" }, { ...refund, payment_intent: "pi_other" }, { ...refund, payment_intent: null },
    { ...refund, currency: "eur" }, { ...refund, amount: 1235 }, { ...refund, amount: 0 }, { ...refund, status: "new" }
  ]) await assert.rejects(retrieve(), uncertain);
  record = refund;
  session = stripeSession({ payment_intent: "pi_test" });
  await assert.rejects(retrieve(), uncertain);
  await assert.rejects(provider.retrieve({ attemptId, reference, refundReference: "../charges" }, signal), uncertain);
});
