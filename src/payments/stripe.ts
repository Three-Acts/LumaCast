import { createHmac, timingSafeEqual } from "node:crypto";
import {
  InvalidWebhookError, PaymentProviderError, PaymentSetupError, type PaymentAdapter, type PaymentEnv, type PaymentNotice,
  type WebsitePayment, type WebsiteRefund
} from "@three-acts/sdk/payments";

type StripeOptions = {
  site: string;
  secretKey: string;
  webhookSecret: string;
  fetch?: typeof fetch;
  now?: () => number;
};
type StripeRequest = { signal: AbortSignal; body?: URLSearchParams; idempotencyKey?: string };

const stripeApi = "https://api.stripe.com/v1/";
const stripeVersion = "2026-11-18.endive";
const minimumMinorAmounts = { usd: 50, eur: 50, gbp: 30, zar: 50 };
const attemptMetadata = "three_acts_attempt_id";
const siteMetadata = "three_acts_site_key";
const sessionId = /^cs_[a-zA-Z0-9_]{1,246}$/;
const intentId = /^pi_[a-zA-Z0-9_]{1,240}$/;
const refundId = /^re_[a-zA-Z0-9_]{1,240}$/;
const sessionPageSize = 100;
const maxSessionPages = 10;
const checkoutEvents = [
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
  "checkout.session.expired"
];
const refundEvents = ["refund.created", "refund.updated", "refund.failed"];
/**
 * Stripe refuses to close a page within 30 minutes of creating it, which is all the time a shopper
 * has. The API holds the stock for five minutes after `expiresAt`, so the page can close in between.
 */
const extraSeconds = 3 * 60;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isId(value: unknown, pattern: RegExp): value is string {
  return typeof value === "string" && pattern.test(value);
}

function isAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0;
}

function checkoutUrl(input: unknown): string {
  const url = typeof input === "string" && URL.canParse(input) ? new URL(input) : undefined;
  if (url?.origin !== "https://checkout.stripe.com" || url.username || url.password) throw new PaymentProviderError();
  return url.href;
}

function verifySignature(body: Uint8Array, signature: string, secret: string, now: number): void {
  if (signature.length > 8192) throw new InvalidWebhookError();
  const fields = signature.split(",").map((part) => part.trim());
  const timestamps = fields.filter((field) => field.startsWith("t="));
  if (timestamps.length !== 1) throw new InvalidWebhookError();
  const timestamp = timestamps[0].slice(2);
  const seconds = Number(timestamp);
  if (!/^\d{1,16}$/.test(timestamp) || !Number.isSafeInteger(seconds) ||
      Math.abs(Math.floor(now / 1000) - seconds) > 300) throw new InvalidWebhookError();

  const expected = createHmac("sha256", secret).update(`${timestamp}.`).update(body).digest();
  const matches = fields.some((field) => /^v1=[0-9a-f]{64}$/i.test(field) &&
    timingSafeEqual(expected, Buffer.from(field.slice(3), "hex")));
  if (!matches) throw new InvalidWebhookError();
}

/** Stripe Checkout with cards. Reads `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET`. */
export function stripe(env: PaymentEnv): PaymentAdapter {
  return createStripe({
    site: env.site, secretKey: env.secret("STRIPE_SECRET_KEY"), webhookSecret: env.secret("STRIPE_WEBHOOK_SECRET")
  });
}

export function createStripe({ site, secretKey, webhookSecret, fetch: fetcher = fetch, now = Date.now }: StripeOptions): PaymentAdapter {
  const mode = /^(?:sk|rk)_(test|live)_[a-zA-Z0-9_]+$/.exec(secretKey)?.[1];
  if (mode !== "test" && mode !== "live") throw new PaymentSetupError("STRIPE_SECRET_KEY");
  if (!/^whsec_.{4,}$/.test(webhookSecret)) throw new PaymentSetupError("STRIPE_WEBHOOK_SECRET");
  const live = mode === "live";

  async function request(path: string, { signal, body, idempotencyKey }: StripeRequest): Promise<Record<string, unknown>> {
    const headers = new Headers({
      Accept: "application/json",
      Authorization: `Bearer ${secretKey}`,
      "Stripe-Version": stripeVersion
    });
    if (body) headers.set("Content-Type", "application/x-www-form-urlencoded");
    if (idempotencyKey) headers.set("Idempotency-Key", idempotencyKey);
    try {
      const response = await fetcher(stripeApi + path, { method: body ? "POST" : "GET", headers, body, redirect: "error", signal });
      if (!response.ok) throw new PaymentProviderError(response.status);
      const result: unknown = await response.json();
      if (isRecord(result)) return result;
    } catch (error) {
      if (error instanceof PaymentProviderError) throw error;
    }
    // A failed request does not establish whether Stripe acted on it.
    throw new PaymentProviderError();
  }

  /** Stripe accounts can also collect payments for other sites, or outside the platform. */
  function attemptOf(session: Record<string, unknown>): string | undefined {
    const metadata = isRecord(session.metadata) ? session.metadata : {};
    const attemptId = metadata[attemptMetadata];
    if (attemptId === undefined && metadata[siteMetadata] === undefined) return undefined;
    if (typeof attemptId !== "string" || typeof metadata[siteMetadata] !== "string") throw new PaymentProviderError();
    return metadata[siteMetadata] === site ? attemptId : undefined;
  }

  /** A completed session stays unpaid while a delayed payment runs, and after it has failed. Its PaymentIntent tells them apart. */
  async function delayedStatus(id: unknown, signal: AbortSignal): Promise<"pending" | "failed"> {
    if (!isId(id, intentId)) throw new PaymentProviderError();
    const intent = await request(`payment_intents/${id}`, { signal });
    if (intent.object !== "payment_intent" || intent.id !== id || intent.livemode !== live || typeof intent.status !== "string") {
      throw new PaymentProviderError();
    }
    return intent.status === "requires_payment_method" || intent.status === "canceled" ? "failed" : "pending";
  }

  async function readSession(session: Record<string, unknown>, signal: AbortSignal): Promise<WebsitePayment> {
    const { id, status: state, payment_status: paid, currency, amount_total: amountMinor } = session;
    const attemptId = attemptOf(session);
    if (session.object !== "checkout.session" || session.mode !== "payment" || session.livemode !== live || !attemptId ||
        !isId(id, sessionId) || !isId(currency, /^[a-z]{3}$/) || !isAmount(amountMinor)) throw new PaymentProviderError();
    const payment = { attemptId, reference: id, amountMinor, currency };
    if (state === "complete" && paid === "paid") return { ...payment, status: "paid" };
    if (state === "complete" && paid === "unpaid") return { ...payment, status: await delayedStatus(session.payment_intent, signal) };
    if (state === "expired" && paid === "unpaid") return { ...payment, status: "expired" };
    if (state === "open" && paid === "unpaid") return { ...payment, status: "pending", redirectUrl: checkoutUrl(session.url) };
    throw new PaymentProviderError();
  }

  /** The refund as Stripe reports it now, or nothing while it is not final. */
  async function readRefund(
    id: string, session: Record<string, unknown>, payment: WebsitePayment, signal: AbortSignal
  ): Promise<WebsiteRefund | undefined> {
    if (!refundId.test(id)) throw new PaymentProviderError();
    const { object, id: reference, status, amount, currency, payment_intent: intent } = await request(`refunds/${id}`, { signal });
    if (object !== "refund" || reference !== id || !isId(intent, intentId) || intent !== session.payment_intent ||
        payment.status !== "paid" || currency !== payment.currency || !isAmount(amount) || amount > payment.amountMinor) {
      throw new PaymentProviderError();
    }
    if (status === "succeeded" || status === "failed" || status === "canceled") return { reference: id, amountMinor: amount, status };
    if (status !== "pending" && status !== "requires_action") throw new PaymentProviderError();
  }

  // Refunds carry a PaymentIntent, not our Checkout Session reference.
  async function refundNotice(refund: Record<string, unknown>, signal: AbortSignal): Promise<PaymentNotice | null> {
    const { id, payment_intent: intent } = refund;
    if (refund.object !== "refund" || !isId(id, refundId)) throw new PaymentProviderError();
    if (intent === null) return null;
    if (!isId(intent, intentId)) throw new PaymentProviderError();
    const page = await request(`checkout/sessions?${new URLSearchParams({ payment_intent: intent, limit: "2" })}`, { signal });
    if (page.object !== "list" || page.has_more !== false || !Array.isArray(page.data) || page.data.length > 1) throw new PaymentProviderError();
    if (!page.data.length) return null;
    const session: unknown = page.data[0];
    if (!isRecord(session) || session.object !== "checkout.session" || session.livemode !== live ||
        session.payment_intent !== intent || !isId(session.id, sessionId)) throw new PaymentProviderError();
    const attemptId = attemptOf(session);
    return attemptId ? { attemptId, reference: session.id, refundReference: id } : null;
  }

  return {
    provider: "stripe",
    mode,
    fingerprint: secretKey,
    methods: ["card"],
    currencies: Object.fromEntries(Object.entries(minimumMinorAmounts).map(([code, min]) => [code, { min, max: 99_999_999 }])),

    async start(input, signal) {
      const body = new URLSearchParams({
        mode: "payment",
        ui_mode: "hosted_page",
        expires_at: String(input.expiresAt + extraSeconds),
        "payment_method_types[0]": "card",
        "adaptive_pricing[enabled]": "false",
        "line_items[0][quantity]": "1",
        "line_items[0][price_data][currency]": input.currency,
        "line_items[0][price_data][unit_amount]": String(input.amountMinor),
        "line_items[0][price_data][product_data][name]": "Order total",
        customer_email: input.email,
        success_url: input.successUrl,
        cancel_url: input.cancelUrl,
        [`metadata[${attemptMetadata}]`]: input.attemptId,
        [`metadata[${siteMetadata}]`]: site
      });
      return readSession(await request("checkout/sessions", { signal, body, idempotencyKey: `three-acts-checkout:${input.attemptId}` }), signal);
    },

    async retrieve({ reference, refundReference }, signal) {
      if (!sessionId.test(reference)) throw new PaymentProviderError();
      const session = await request(`checkout/sessions/${reference}`, { signal });
      const payment = await readSession(session, signal);
      return refundReference === undefined ? { payment } : { payment, refund: await readRefund(refundReference, session, payment, signal) };
    },

    async find({ attemptId, createdAfter, createdBefore }, signal) {
      const params = new URLSearchParams({
        "created[gte]": String(createdAfter),
        "created[lte]": String(createdBefore),
        limit: String(sessionPageSize)
      });
      const seen = new Set<string>();
      let match: Record<string, unknown> | undefined;
      let lastCreated = createdBefore;

      for (let pageIndex = 0; pageIndex < maxSessionPages; pageIndex++) {
        const page = await request(`checkout/sessions?${params}`, { signal });
        if (page.object !== "list" || typeof page.has_more !== "boolean" ||
            !Array.isArray(page.data) || page.data.length > sessionPageSize) throw new PaymentProviderError();
        let lastId: string | undefined;
        for (const row of page.data as unknown[]) {
          if (!isRecord(row) || row.object !== "checkout.session" || row.livemode !== live || !isId(row.id, sessionId) ||
              seen.has(row.id) || !isAmount(row.created) || row.created < createdAfter || row.created > lastCreated ||
              (row.metadata !== null && !isRecord(row.metadata))) throw new PaymentProviderError();
          seen.add(row.id);
          lastId = row.id;
          lastCreated = row.created;

          const metadata = row.metadata ?? {};
          if (metadata[attemptMetadata] === undefined && metadata[siteMetadata] === undefined) continue;
          if (typeof metadata[attemptMetadata] !== "string" || typeof metadata[siteMetadata] !== "string") throw new PaymentProviderError();
          if (metadata[attemptMetadata] !== attemptId) continue;
          if (metadata[siteMetadata] !== site || match) throw new PaymentProviderError();
          match = row;
        }
        // Check the entire range, even after finding a match, so an
        // ambiguous second session cannot be mistaken for canonical evidence.
        if (!page.has_more) return match ? readSession(match, signal) : null;
        if (!lastId) throw new PaymentProviderError();
        params.set("starting_after", lastId);
      }
      throw new PaymentProviderError();
    },

    async webhook({ body, headers }, signal) {
      verifySignature(body, headers.get("stripe-signature") ?? "", webhookSecret, now());
      let event: unknown;
      try {
        event = JSON.parse(new TextDecoder().decode(body));
      } catch {
        throw new InvalidWebhookError();
      }
      if (!isRecord(event) || event.object !== "event" || event.livemode !== live || typeof event.type !== "string") throw new InvalidWebhookError();
      const isRefund = refundEvents.includes(event.type);
      if (!isRefund && !checkoutEvents.includes(event.type)) return null;
      const subject = isRecord(event.data) ? event.data.object : undefined;
      if (!isRecord(subject)) throw new PaymentProviderError();
      if (isRefund) return refundNotice(subject, signal);

      if (subject.object !== "checkout.session" || !isId(subject.id, sessionId)) throw new PaymentProviderError();
      const attemptId = attemptOf(subject);
      return attemptId ? { attemptId, reference: subject.id } : null;
    }
  };
}
