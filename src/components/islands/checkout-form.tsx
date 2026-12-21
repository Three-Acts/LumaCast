import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { authApiPaths } from "@three-acts/sdk/auth";
import { useAuth, type AuthContextValue } from "@three-acts/sdk/auth/react";
import type { Customer, CheckoutRequest, HostedCheckoutResponse, PaymentMethod, QuoteResponse } from "@three-acts/sdk/commerce";
import { useCart } from "@three-acts/sdk/commerce/react";
import { EMAIL_PREFERENCE_LABEL } from "../account/email-preference";
import { AddressFields } from "../checkout/address-fields";
import { checkoutContact, checkoutDetails, type Draft } from "../checkout/checkout-details";
import { checkoutErrorField, checkoutLabels, validateDetails, type FormErrors } from "../checkout/checkout-errors";
import { estimateLabel } from "../checkout/countries";
import { discardGuestRetry, saveGuestRetry, supportsGuestRetry } from "../checkout/guest-retry";
import { GuestRetryNotice } from "../checkout/guest-retry-notice";
import { OrderSummary } from "../checkout/order-summary";
import {
  bindPaymentAttempt, PaymentBindingError, paymentStatusPath, preparePaymentAttempt, safePaymentRedirect, startBoundCheckout
} from "../checkout/payment-attempt";
import { PaymentBindingRecovery, PaymentUnavailable, type PendingBinding } from "../checkout/previous-payment";
import { usePreviousPayment } from "../checkout/use-previous-payment";
import { QuoteChange } from "../checkout/quote-change";
import { isUncertainSubmission, useCheckoutRecovery } from "../checkout/simulated-attempt";
import { SHIPPING_METHOD, useCartQuote } from "../checkout/use-cart-quote";
import { useShopDestination } from "../checkout/use-shop-destination";
import { useValidatedDiscount } from "../checkout/use-validated-discount";
import { Button } from "../ui/button";
import { EmptyState } from "../ui/empty-state";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";
import { createShopperApiFetch } from "../../lib/api-client";
import { cartStore } from "../../lib/cart";
import { apiFetch as guestApiFetch } from "../../lib/public-api-client";
import { sessionStore } from "../../lib/session-store";
import { AppProviders } from "../../lib/providers";

const METHOD_LABELS: Record<PaymentMethod, string> = {
  card: "Card",
  paypal: "PayPal",
  apple_pay: "Apple Pay",
  eft: "EFT",
  gift_card: "Gift card"
};
const DEMO_METHODS: PaymentMethod[] = ["card", "paypal", "apple_pay", "eft"];

type CheckoutIdentity = Pick<AuthContextValue, "user" | "status">;

function CheckoutFormInner({ user, status }: CheckoutIdentity) {
  const { cart, lines, persistence } = useCart();
  const userId = user?.id;
  const previous = usePreviousPayment(userId, status !== "initializing");
  const { submitSimulatedCheckout, recovery, unresolved, holdForRetry } = useCheckoutRecovery(userId);
  const destination = useShopDestination(Boolean(lines.length && !previous && !unresolved));
  const { delivery } = destination;

  const [draft, setDraft] = useState<Draft>({});
  const [deliveryChanged, setDeliveryChanged] = useState(false);
  const addressNotice = useRef<HTMLHeadingElement>(null);
  const [profile, setProfile] = useState<Customer | null>();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("card");
  const [notes, setNotes] = useState("");
  const [saveDetails, setSaveDetails] = useState(false);
  const [paymentPath, setPaymentPath] = useState<string>();
  const [pendingBinding, setPendingBinding] = useState<PendingBinding>();
  const [validating, setValidating] = useState(false);
  const [serverField, setServerField] = useState<string>();
  const [problem, setProblem] = useState<{ quote: QuoteResponse; message: string }>();
  const [unavailableQuote, setUnavailableQuote] = useState<QuoteResponse>();
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  const summary = useRef<HTMLHeadingElement>(null);
  const [failure, setFailure] = useState(0);

  useEffect(() => {
    if (failure) summary.current?.focus();
  }, [failure]);

  useEffect(() => {
    if (deliveryChanged && !destination.loading) addressNotice.current?.focus();
  }, [deliveryChanged, destination.loading]);

  useEffect(() => {
    if (!import.meta.env.SITE_AUTH || status !== "authenticated" || !userId) return;
    const controller = new AbortController();
    const shopperApiFetch = createShopperApiFetch(userId);
    void shopperApiFetch<{ customer: Customer }>(authApiPaths.account(), { signal: controller.signal })
      .then(({ customer }) => {
        if (!controller.signal.aborted && sessionStore.getState()?.user.id === userId) setProfile(customer);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfile(null);
      });
    return () => controller.abort();
  }, [status, userId]);

  // A provisional country must not consume or remove a saved delivery discount.
  const defaults = userId && profile === undefined ? { ...destination, defaultCountry: "" } : destination;
  const details = checkoutDetails(draft, defaults, profile ?? undefined, user?.email);
  const labels = checkoutLabels(delivery);
  const errors: FormErrors = validating ? validateDetails(details, delivery) : {};
  if (serverField) errors[serverField] ??= `Check your ${labels[serverField].toLowerCase()}.`;
  const invalidFields = Object.keys(labels).filter((field) => errors[field]);
  const country = pendingBinding || paymentPath || previous || destination.error || destination.loading ? "" : details.shipping.country;
  const { staleReason, pendingReason, checkingSaved, activeCode: discountCode, remove } = useValidatedDiscount(cart, country, SHIPPING_METHOD);
  const quote = useCartQuote({ lines, discountCode, country: checkingSaved ? "" : country, shippingMethod: SHIPPING_METHOD }, remove);
  const topError = quote.status === "ready" && problem?.quote === quote.quote ? problem.message : undefined;
  const unavailable = quote.status === "ready" && unavailableQuote === quote.quote;
  const hostedPayment = quote.status === "ready" && quote.quote.payment?.mode === "hosted" ? quote.quote.payment : undefined;
  // A pending, failed or unrecognised quote must never display simulated options.
  const offered = quote.status !== "ready" ? [] : quote.quote.payment === undefined
    ? DEMO_METHODS : hostedPayment?.methods ?? [];
  const methods = offered.filter((value) => Object.hasOwn(METHOD_LABELS, value)).map((value) => ({
    value,
    label: METHOD_LABELS[value],
    helper: hostedPayment ? "Complete payment on the secure payment page." : "Simulated payment for this demo."
  }));
  const selectedMethod = methods.some(({ value }) => value === paymentMethod) ? paymentMethod : methods[0]?.value;

  function edit(change: Draft) {
    const next = { ...draft, ...change };
    setDraft(next);
    if (!serverField) return;
    const updated = checkoutDetails(next, defaults, profile ?? undefined, user?.email);
    const [group, key] = serverField.split(".");
    if (group === "customer" && (key === "name" || key === "email") && updated[key] !== details[key]) setServerField(undefined);
    if (group === "shipping" || group === "billing") {
      const property = key as keyof typeof details.shipping;
      if ((group === "billing" && !updated.separate) || updated[group][property] !== details[group][property]) setServerField(undefined);
    }
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current || pendingBinding || paymentPath || previous || unresolved || unavailable || status === "initializing" || quote.status !== "ready" ||
        !country || !selectedMethod || cartStore.getPersistence() !== "saved" || cartStore.getState() !== cart) return;
    setProblem(undefined);
    setServerField(undefined);
    setValidating(true);
    if (Object.keys(validateDetails(details, delivery)).length) {
      setFailure((count) => count + 1);
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setDeliveryChanged(false);
    const request: CheckoutRequest = {
      lines: cart.lines,
      acceptedQuote: quote.acceptedQuote,
      ...checkoutContact(details, delivery, userId ? draft.marketingOptIn : undefined),
      paymentMethod: selectedMethod,
      ...(discountCode ? { discountCode } : {}),
      ...(notes.trim() ? { notes: notes.trim() } : {})
    };
    const sameOwner = () => !import.meta.env.SITE_AUTH || sessionStore.getState()?.user.id === userId;
    function reviewChange(error: unknown) {
      if (!(error instanceof ApiRequestError) || error.code !== "fulfillment_changed") return quote.reviewChange(error);
      // Never reinterpret a billing address as a delivery instruction, even
      // when the new delivery rate and the old digital total are identical.
      setDraft((current) => ({ ...current, billing: details.billing, shipping: { country: "" }, separateBilling: true }));
      setDeliveryChanged(true);
      setValidating(false);
      destination.retry();
      return true;
    }
    try {
      const api = import.meta.env.SITE_AUTH && userId ? createShopperApiFetch(userId) : guestApiFetch;
      if (!sameOwner()) return;
      if (!userId) discardGuestRetry();
      if (!hostedPayment) {
        await submitSimulatedCheckout(api, request, userId, cart.updatedAt, reviewChange);
        return;
      }

      const attempt = await preparePaymentAttempt(request, userId, cart.updatedAt);
      async function openPayment({ attemptId, status, redirectUrl }: HostedCheckoutResponse["payment"]) {
        if (!sameOwner()) return;
        bindPaymentAttempt(userId, attempt, attemptId);
        if (saveDetails && !userId && status !== "paid") await saveGuestRetry(attemptId, request);
        if (!sameOwner()) return;
        // Back may restore this very document from the browser's page cache.
        // Only the separately consented draft may cross a payment navigation.
        const path = paymentStatusPath(attemptId);
        setPaymentPath(path);
        setPendingBinding(undefined);
        setDraft({});
        setNotes("");
        setSaveDetails(false);
        setValidating(false);
        const redirect = status === "pending" ? safePaymentRedirect(redirectUrl) : undefined;
        window.location.assign(redirect ?? path);
      }
      async function start() {
        if (!sameOwner()) return;
        const result = await startBoundCheckout(api, request, attempt);
        if (!sameOwner()) return;
        if (!("payment" in result)) throw new Error("Payment options changed. Reload checkout and try again.");
        const { payment } = result;
        try {
          await openPayment(payment);
        } catch (error) {
          if (!(error instanceof PaymentBindingError)) throw error;
          // The API accepted this checkout. Only retry its local binding, even
          // when a newer cart or a last-unit hold makes the quote unavailable.
          setPendingBinding({
            attemptId: payment.attemptId,
            orderNumber: payment.status === "paid" ? payment.orderNumber : undefined,
            retry: () => openPayment(payment)
          });
        }
      }
      try {
        await start();
      } catch (error) {
        if (!isUncertainSubmission(error)) throw error;
        holdForRetry(start, "hosted", reviewChange, quote.acceptedQuote);
      }
    } catch (error) {
      if (!sameOwner() || reviewChange(error)) return;
      if (error instanceof ApiRequestError && error.code === "payment_unavailable") {
        setUnavailableQuote(quote.quote);
        return;
      }
      const field = error instanceof ApiRequestError && error.code === "validation_error"
        ? checkoutErrorField(error.message, details, Boolean(userId)) : undefined;
      if (field) setServerField(field);
      else if (error instanceof ApiRequestError && ["validation_error", "cart_changed", "invalid_payment_amount"].includes(error.code)) {
        // Stock or discounts may have changed since the displayed quote. Remove
        // its action until a new total can be confirmed for this exact cart.
        quote.retry();
        return;
      } else {
        setProblem({ quote: quote.quote, message: error instanceof Error ? error.message : "Something went wrong placing your order. Try again." });
      }
      setFailure((count) => count + 1);
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  if (pendingBinding) return <PaymentBindingRecovery binding={pendingBinding} />;
  if (previous) return previous;
  if (paymentPath) {
    return (
      <Notice.Root title="Opening payment">
        <a className="focus-ring font-medium underline underline-offset-sm" href={paymentPath}>Check payment status</a>
      </Notice.Root>
    );
  }
  if (unresolved) return recovery;
  if (cart.lines.length === 0) {
    return (
      <EmptyState.Root
        title="Your cart is empty"
        description="Add something to your cart before checking out."
        action={
          <Button.Link href="/shop" size="lg">
            Go to the shop
          </Button.Link>
        }
      />
    );
  }

  if (destination.error) {
    return (
      <Notice.Root tone="error" title="We couldn’t load checkout">
        <p>{destination.error}</p>
        <button className="focus-ring mt-xs font-medium underline underline-offset-sm" type="button" onClick={destination.retry}>Retry</button>
      </Notice.Root>
    );
  }
  if (destination.loading || status === "initializing") return <Notice.Root>Loading checkout…</Notice.Root>;

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-3xl tablet:grid tablet:grid-cols-summary tablet:items-start">
      <fieldset disabled={submitting} className="flex min-w-0 flex-col gap-2xl">
        <legend className="sr-only">Order details</legend>
        {recovery}
        {!userId && <GuestRetryNotice delivery={delivery} restore={edit} />}
        {deliveryChanged && (
          <section className="flex flex-col gap-xs rounded-card border border-line-strong border-l-heavy p-md text-body text-ink">
            <h2 ref={addressNotice} className="focus-ring font-medium" tabIndex={-1} aria-describedby="checkout-delivery-change">
              Delivery settings changed
            </h2>
            <p id="checkout-delivery-change">
              {delivery ? "This order now requires delivery. We kept your billing address." : "This order no longer requires delivery."}
              {" "}<a href="#shipping.name" className="focus-ring underline underline-offset-sm">
                {delivery ? "Enter the recipient’s details" : "Review your billing address"}
              </a> before you continue.
            </p>
          </section>
        )}
        {invalidFields.length > 0 ? (
          <section className="flex flex-col gap-xs rounded-card border border-line-strong border-l-heavy p-md text-body text-ink">
            <h2 className="focus-ring font-medium" ref={summary} tabIndex={-1}>
              {invalidFields.length === 1 ? "1 field needs attention" : `${invalidFields.length} fields need attention`}
            </h2>
            <ul className="flex flex-wrap gap-x-md gap-y-xs">
              {invalidFields.map((field) => (
                <li key={field}>
                  <a className="focus-ring underline underline-offset-sm" href={`#${field}`}>{labels[field]}</a>
                </li>
              ))}
            </ul>
          </section>
        ) : topError ? (
          <section className="flex flex-col gap-xs rounded-card border border-line-strong border-l-heavy p-md text-body text-ink">
            <h2 ref={summary} className="focus-ring font-medium" tabIndex={-1} aria-describedby="checkout-failure">Couldn’t place your order</h2>
            <p id="checkout-failure">{topError}</p>
          </section>
        ) : null}

        <fieldset className="flex min-w-0 flex-col gap-md border border-line-strong rounded-card bg-surface p-xl">
          <legend className="mb-2xs text-h3 font-medium tracking-ui text-ink">Contact</legend>
          <div className="grid gap-md tablet:grid-cols-2">
            <Field.Root id="customer.name" label="Full name" required error={errors["customer.name"]} announceError={false}>
              <Field.Input value={details.name} onChange={(event) => edit({ name: event.target.value })} autoComplete="name" required />
            </Field.Root>
            <Field.Root
              id="customer.email" label="Email" required error={errors["customer.email"]} announceError={false}
              hint={userId ? "Locked to your account’s email." : undefined}
            >
              <Field.Input
                type="email" value={details.email} onChange={(event) => edit({ email: event.target.value })}
                autoComplete="email" disabled={Boolean(userId)} required
              />
            </Field.Root>
          </div>
          <Field.Root label="Phone" hint="Optional — for order updates.">
            <Field.Input type="tel" value={details.phone} onChange={(event) => edit({ phone: event.target.value })} autoComplete="tel" />
          </Field.Root>
        </fieldset>

        <AddressFields
          delivery={delivery} address={details.shipping} errors={errors}
          onEdit={(change) => edit(delivery ? { shipping: { ...draft.shipping, ...change } } : { billing: { ...draft.billing, ...change } })}
        />
        {delivery && (
          <Field.Checkbox
            label="Use delivery address for billing" checked={!details.separate}
            onChange={(event) => edit({ separateBilling: !event.target.checked })}
          />
        )}
        {details.separate && (
          <AddressFields secondary address={details.billing} errors={errors}
            onEdit={(change) => edit({ billing: { ...draft.billing, ...change } })} />
        )}

        {methods.length > 0 && (
          <fieldset className="flex min-w-0 flex-col gap-sm border border-line-strong rounded-card bg-surface p-xl">
            <legend className="mb-2xs text-h3 font-medium tracking-ui text-ink">Payment method</legend>
            <div className={methods.length > 1 ? "grid gap-sm tablet:grid-cols-2" : "grid gap-sm"}>
              {methods.map((option) => (
                <label key={option.value} className="flex cursor-pointer items-start gap-sm border border-line-strong rounded-card p-md has-checked:border-thick">
                  <input
                    id={selectedMethod === option.value ? "paymentMethod" : undefined}
                    type="radio" name="payment-method" value={option.value} checked={selectedMethod === option.value}
                    aria-invalid={Boolean(errors.paymentMethod) || undefined}
                    aria-describedby={errors.paymentMethod ? "payment-error" : undefined}
                    onChange={() => { setPaymentMethod(option.value); if (serverField === "paymentMethod") setServerField(undefined); }}
                    className="focus-ring mt-3xs size-md accent-ink"
                  />
                  <span className="flex flex-col">
                    <span className="text-body font-medium text-ink">{option.label}</span>
                    <span className="text-small text-ink">{option.helper}</span>
                  </span>
                </label>
              ))}
            </div>
            {errors.paymentMethod && <p id="payment-error" className="text-small font-medium text-ink">{errors.paymentMethod}</p>}
          </fieldset>
        )}

        <fieldset className="flex min-w-0 flex-col gap-md border border-line-strong rounded-card bg-surface p-xl">
          <legend className="sr-only">Additional details</legend>
          {userId && (
            <Field.Checkbox
              label={EMAIL_PREFERENCE_LABEL}
              hint="Your email preference is saved when we accept checkout, even if payment fails."
              checked={details.marketingOptIn}
              onChange={(event) => edit({ marketingOptIn: event.target.checked })}
            />
          )}
          {!userId && hostedPayment && supportsGuestRetry() && (
            <Field.Checkbox
              label="Keep my details for a retry in this tab"
              hint={
                <>
                  Save my name, email and billing address for 15 minutes. I can choose to reuse them if payment fails.
                  {delivery && (details.separate
                    ? " Delivery details aren’t saved. I’ll enter them again on retry."
                    : " Delivery details aren’t saved separately. I’ll enter them again on retry.")}
                </>
              }
              checked={saveDetails}
              onChange={(event) => setSaveDetails(event.target.checked)}
            />
          )}
          <Field.Root label="Order notes" hint="Optional — anything else we should know.">
            <Field.Textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={3} />
          </Field.Root>
        </fieldset>
      </fieldset>

      <div className="flex min-w-0 flex-col gap-md tablet:sticky tablet:top-xl">
        {pendingReason && <Notice.Root tone="info">{pendingReason} Code {cart.discountCode} is saved for another destination.</Notice.Root>}
        {staleReason && <Notice.Root tone="error">Discount removed. {staleReason}</Notice.Root>}
        {persistence !== "saved" && (
          <Notice.Root tone="error" title="Your cart has unsaved changes">
            <a className="focus-ring underline underline-offset-sm" href="/cart">Review your cart before checkout</a>
          </Notice.Root>
        )}
        {!country ? (
          <Notice.Root>
            <a className="focus-ring underline underline-offset-sm" href="#shipping.country">Choose a country</a> to see your total.
          </Notice.Root>
        ) : quote.status === "ready" ? (
          <>
            <QuoteChange review={quote.change} deliveryChanged={deliveryChanged} />
            <OrderSummary
              breakdown={quote.quote.breakdown}
              pricedLines={quote.quote.pricedLines}
              discountCode={discountCode}
              note={estimateLabel(country)}
              footer={selectedMethod && !unavailable ? (
                <Button.Root type="submit" size="lg" disabled={persistence !== "saved"} loading={submitting} className="w-full justify-center">
                  {deliveryChanged ? "Confirm updated order" : quote.change?.confirmLabel ?? (hostedPayment ? "Continue to payment" : "Place order")}
                </Button.Root>
              ) : <PaymentUnavailable />}
            />
          </>
        ) : quote.status === "error" && quote.unavailable ? (
          <PaymentUnavailable />
        ) : quote.status === "error" ? (
          <Notice.Root tone="error" title="Couldn't calculate your order total">
            <p>{quote.message}</p>
            <div className="mt-xs flex flex-wrap gap-md">
              <button type="button" onClick={quote.retry} className="focus-ring font-medium underline underline-offset-sm">
                Retry total
              </button>
              <a href="/cart" className="focus-ring font-medium underline underline-offset-sm">Review cart</a>
            </div>
          </Notice.Root>
        ) : (
          <Notice.Root tone="info">Calculating your order total…</Notice.Root>
        )}
      </div>
    </form>
  );
}

function CheckoutSession() {
  const { user, status } = useAuth();
  return <CheckoutFormInner key={user?.id ?? "guest"} user={user} status={status} />;
}

export function CheckoutForm() {
  return (
    <AppProviders auth shopping>
      {import.meta.env.SITE_AUTH ? <CheckoutSession /> : <CheckoutFormInner user={null} status="anonymous" />}
    </AppProviders>
  );
}

export default CheckoutForm;
