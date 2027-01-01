# Take payments

Each website runs its own payment provider. The provider's keys live only in that website's Vercel project. They never go into Source, the API or the repository.

- `src/payments.ts` chooses the provider. It is the only file you change to use Stripe.
- `src/payments/stripe.ts` is the adapter for Stripe, as an example. Each website has its own copy of the adapters it uses. A fix to one has to be made in every website that has it.
- `api/payments/[action].ts` is a Vercel Function that the API and the provider call. Leave it as it is.
- The API prices the cart, holds stock, creates the order and checks every payment against it. Source shows the result.

A new website starts with payments off. A copy of another client's website does too, because Vercel variables are not part of the repository. Check `src/payments.ts` in a copy, since it still names the other client's provider.

## Turn on Stripe

1. Replace the contents of `src/payments.ts`:

   ```ts
   export { stripe as default } from "./payments/stripe.js";
   ```

2. In Stripe, add a webhook endpoint for `https://<the site's domain>/api/payments/webhook` with these events:
   - `checkout.session.completed`
   - `checkout.session.async_payment_succeeded`
   - `checkout.session.async_payment_failed`
   - `checkout.session.expired`
   - `refund.created`
   - `refund.updated`
   - `refund.failed`
3. Set the variables below, then deploy.

Stripe takes cards in USD, EUR, GBP and ZAR on its own payment page, `checkout.stripe.com`. A custom Checkout domain is not supported. A Stripe account can serve more than one website. Each one ignores the others' payments.

## Set the variables

Set them in the website's **production** Vercel project, for the **Production** environment only. Mark them as sensitive. Don't add them to the staging project or to Preview. Payments stay off there, because test orders would use the site's real stock.

| Variable | Value |
| --- | --- |
| `PAYMENT_SITE_SECRET` | Lets the API and this website recognise each other. Source sets it on the websites it creates. For any other website, set the same random value of at least 32 characters here and in the site's API settings. |
| `PAYMENT_MODE` | `test` while you use test keys. Remove it for live keys. |
| `STRIPE_SECRET_KEY` | Stripe's secret key. A restricted key must be able to create and read Checkout Sessions, and to read PaymentIntents and refunds. |
| `STRIPE_WEBHOOK_SECRET` | The signing secret of the webhook endpoint. It starts with `whsec_`. |

`API_ORIGIN`, `PUBLIC_WORKSPACE` and `PUBLIC_SITE` must be set too, as for every website.

**Redeploy after every change.** A running deployment keeps its old values.

Never start the name of a secret with `PUBLIC_` or `VITE_`. Those values are copied into browser code. The build fails if it finds one, or if browser code imports payment code.

## The webhook address

The provider and the API must reach the production domain directly. Use the domain that serves the site, not one that redirects to it. Production must not ask visitors for a Vercel login.

**When the domain changes, update the webhook address at the provider the same day.** Until then the provider's messages don't arrive. Payments still update later, when the API checks the open ones. A refund is only recorded when its message arrives, so resend the failed ones at the provider afterwards.

## Test before launch

Test on the production address with test keys.

1. Set the test keys and `PAYMENT_MODE=test`, then redeploy.
2. Pay with a [Stripe test card](https://docs.stripe.com/testing). The order appears in Source, marked as a test payment.
3. Open a payment page and leave without paying. The order must not show as paid, and its stock returns within 40 minutes.
4. Refund the paid order in Stripe. The refund appears in Source once it is final.
5. In Stripe, check that every webhook delivery got a 200 answer.

Test orders use real stock. Correct the stock afterwards.

`astro dev` does not run the payment function. For work on the checkout pages, use the simulated payments of a local API.

## Go live

1. Add the webhook endpoint again in Stripe's live mode. It has a different signing secret.
2. Replace both Stripe variables with the live values. Remove `PAYMENT_MODE`.
3. Redeploy.
4. Buy something with a real card, check the order in Source, then refund it.

Test keys without `PAYMENT_MODE=test` are refused, and so are live keys with it. Test payments that are still open end at their time limit.

## Replace a key

You can replace a key of the **same account** at any time. Change the variable, redeploy, then revoke the old key. Payments that already have a payment page still complete. If a key has leaked, revoke it first.

## Switch provider or account

An open payment can only be checked with the account that started it.

1. Turn the shop off in Source.
2. Wait until no payment is open. A shopper has 30 minutes to pay, and an unpaid checkout ends by itself a few minutes later. If the old provider can't close its payment page, wait 100 minutes instead, so that money that still arrives is noticed. Source lists payments that still need attention.
3. Change `src/payments.ts` and the variables. Remove the old provider's variables. Redeploy.
4. Test as before launch, then turn the shop on.

Refunds that you make later in the old account no longer appear in Source.

## When payments don't work

Open the logs of the payment function in Vercel and search for `[payments]`. The message names the variable or the step. It never contains a key.

| What you see | Likely cause |
| --- | --- |
| Online payment is unavailable, and the log is empty | `src/payments.ts` has no provider, that change isn't deployed, or the API can't reach the domain |
| `PAYMENT_SITE_SECRET` is named in the log | The variable is missing, too short, or set after the last deployment |
| The signature did not match | `PAYMENT_SITE_SECRET`, `PUBLIC_WORKSPACE` or `PUBLIC_SITE` differs from the site's API settings |
| The API answered the notice with another status | The API could not accept the payment yet. The provider sends the webhook again |

## Use another provider

Check that the provider can do all of this before you promise it to a client:

- It takes the payment on its own HTTPS page. Card details never touch this website.
- Starting the same payment twice gives the same payment. It accepts an idempotency key or a unique reference.
- Your server can look up a payment by the provider's ID, with its status, amount and currency.
- Your server can look up a payment by your reference, so you can prove that none exists.
- The payment page can close at a set time. Every checkout that isn't paid ends by itself after 30 minutes and a few more, and its stock is for sale again. If the page stays open, a shopper can still pay. No order is made then, Source shows the payment as needing attention, and someone has to refund it.
- It signs its webhooks, and sends them again when the answer isn't 200.
- Your server can look up a refund by its ID.
- It sends a message when a refund is final. A provider that sends only one message, while the refund is still pending, does not fit. The website accepts that message with a 200, nothing is recorded yet, and the final result would be missed.

Write the adapter in `src/payments/`. It runs in Node.js without the website's bundler, so end relative imports in `.js` and read variables only through `secret` and `value`. `npm run typecheck` finds mistakes in both.

- `secret(name)` reads a required key. It is kept out of replies and logs. `value(name)` reads an optional setting. Use `value` for anything that a shopper may see, such as a merchant ID in the payment address.
- `start` begins the payment and returns the page's address as `redirectUrl`. Have the page close at `expiresAt`, or at most three minutes later. The API repeats a request with the same `attemptId` when an answer was lost. Never create a second payment for it.
- `retrieve` reads the payment from the provider. Report a declined or cancelled payment as `failed` and a closed page as `expired`. With `refundReference` it also reads that refund, and leaves `refund` out until the refund is final. The provider's next message about it then records the result.
- `find` looks for a payment by `attemptId`. Return `null` only when the provider has proved that there is none. Throw when you aren't sure.
- `webhook` checks the provider's signature over `body`, which holds the exact bytes received. Return the IDs of the payment, and of the refund for a refund event. Return `null` for events that aren't about this website's payments. A webhook never says that a payment succeeded. The API asks `retrieve`.
- Store `site` with the payment when the account also serves other websites, and check it in `webhook`.
- Amounts are whole numbers in the currency's smallest unit. R125.00 is `12500`.
- Pass `signal` to every request, so it stops when time runs out.
- `fingerprint` identifies the account. Use the key or the merchant ID. It is hashed before it leaves the website.

Throw `PaymentProviderError` when the provider fails or its answer is unclear, and `InvalidWebhookError` when a signature is wrong. The function around the adapter checks the API's signature, the attempt, the amount, the currency and the payment address, and refuses an answer that doesn't match.

This is a complete adapter for an imaginary provider:

```ts
// src/payments/acme.ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { definePayments, InvalidWebhookError, PaymentProviderError, type WebsitePayment } from "@three-acts/sdk/payments";

type AcmePayment = { id: string; order: string; state: string; amount: number; currency: string; pageUrl?: string };
type AcmeRefund = { id: string; paymentId: string; state: string; amount: number };
type AcmeEvent = { paymentId?: string; order?: string; site?: string; refundId?: string };

const statuses: Record<string, WebsitePayment["status"]> = { open: "pending", paid: "paid", declined: "failed", closed: "expired" };
const refundStatuses: Record<string, "succeeded" | "failed"> = { done: "succeeded", rejected: "failed" };

export const acme = definePayments(({ site, secret }) => {
  const key = secret("ACME_SECRET_KEY");
  const webhookKey = secret("ACME_WEBHOOK_KEY");

  async function request<T>(path: string, signal: AbortSignal, body?: object): Promise<T> {
    const response = await fetch(`https://api.acme.example/v1/${path}`, {
      method: body ? "POST" : "GET", signal, redirect: "error",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      ...(body && { body: JSON.stringify(body) })
    });
    if (!response.ok) throw new PaymentProviderError(response.status);
    return await response.json() as T;
  }

  function read(payment: AcmePayment): WebsitePayment {
    const status = statuses[payment.state];
    if (!status) throw new PaymentProviderError();
    return {
      attemptId: payment.order, reference: payment.id, status, amountMinor: payment.amount, currency: payment.currency.toLowerCase(),
      ...(status === "pending" ? { redirectUrl: payment.pageUrl } : {})
    };
  }

  return {
    provider: "acme",
    mode: key.startsWith("test_") ? "test" : "live",
    fingerprint: key,
    methods: ["card", "eft"],
    currencies: { zar: { min: 500, max: 50_000_000 } },

    async start({ attemptId, amountMinor, currency, email, successUrl, cancelUrl, expiresAt }, signal) {
      // Acme returns the first payment again when `order` repeats.
      return read(await request<AcmePayment>("payments", signal, {
        order: attemptId, site, amount: amountMinor, currency, email, successUrl, cancelUrl, closesAt: expiresAt
      }));
    },

    async retrieve({ reference, refundReference }, signal) {
      const payment = read(await request<AcmePayment>(`payments/${encodeURIComponent(reference)}`, signal));
      if (!refundReference) return { payment };
      const refund = await request<AcmeRefund>(`refunds/${encodeURIComponent(refundReference)}`, signal);
      if (refund.paymentId !== reference) throw new PaymentProviderError();
      const status = refundStatuses[refund.state];
      return status ? { payment, refund: { reference: refund.id, amountMinor: refund.amount, status } } : { payment };
    },

    async find({ attemptId }, signal) {
      const { payments } = await request<{ payments: AcmePayment[] }>(`payments?order=${attemptId}`, signal);
      if (!Array.isArray(payments) || payments.length > 1) throw new PaymentProviderError();
      return payments[0] ? read(payments[0]) : null;
    },

    async webhook({ body, headers }) {
      const expected = createHmac("sha256", webhookKey).update(body).digest();
      const received = Buffer.from(headers.get("acme-signature") ?? "", "hex");
      if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw new InvalidWebhookError();
      const event = JSON.parse(new TextDecoder().decode(body)) as AcmeEvent;
      if (event.site !== site || !event.order || !event.paymentId) return null;
      return { attemptId: event.order, reference: event.paymentId, ...(event.refundId ? { refundReference: event.refundId } : {}) };
    }
  };
});
```

```ts
// src/payments.ts
export { acme as default } from "./payments/acme.js";
```

Add a test next to the ones in `tests/` that runs the adapter through `createPaymentsHandler` with the provider's answers faked. `tests/payments.test.ts` shows how. Then test with the provider's test account before launch, as above.
