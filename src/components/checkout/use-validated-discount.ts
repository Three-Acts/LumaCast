import { useCallback, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { shopApiPaths, type Cart, type ShippingMethod, type ValidateDiscountResponse } from "@three-acts/sdk/commerce";
import { useCartStore } from "@three-acts/sdk/commerce/react";
import { apiFetch } from "../../lib/api-client";
import { sessionStore } from "../../lib/session-store";

type Resolution = { code: string; pendingReason?: string };

function resolve(code: string, response: ValidateDiscountResponse): Resolution | undefined {
  if (response.valid && response.discount) return { code: response.discount.code };
  if (response.destinationDependent) {
    return { code, pendingReason: response.reason ?? "This code depends on the delivery destination." };
  }
}

/** Re-evaluate the cart against the exact destination passed to the quote. */
export function useValidatedDiscount(cart: Cart, country: string, shippingMethod: ShippingMethod) {
  const store = useCartStore();
  const getPrincipal = useCallback(() => store.getPrincipal() ?? sessionStore.getState()?.user.id, [store]);
  const principal = useSyncExternalStore(sessionStore.subscribe, getPrincipal, () => undefined);
  const context = useMemo(() => ({
    cart, country, store, principal,
    pricingKey: JSON.stringify([cart.lines, country, shippingMethod, principal]),
    isCurrent: () => store.getState() === cart && getPrincipal() === principal,
    validate: (code: string, signal: AbortSignal) =>
      apiFetch<ValidateDiscountResponse>(shopApiPaths.validateDiscount(), {
        method: "POST",
        body: JSON.stringify({ code, lines: cart.lines, country, shippingMethod }),
        signal
      }),
    save: (code: string | undefined, signal: AbortSignal) =>
      store.mutate({ type: "setDiscountCode", code, expected: cart, signal })
  }), [cart, country, shippingMethod, store, principal, getPrincipal]);

  const [checked, setChecked] = useState<{ context: typeof context; result?: Resolution }>();
  const [removed, setRemoved] = useState<{ principal?: string; reason: string }>();
  const [submission, setSubmission] = useState<{ context: typeof context; error?: string }>();
  const action = useRef<AbortController | undefined>(undefined);
  const applied = useRef<{ context: typeof context; code: string; response: ValidateDiscountResponse } | undefined>(undefined);

  // Saved-code checks have an independent lifetime. Editing an unapplied code
  // cannot cancel this check, and a late rejection must never delete a new code.
  useLayoutEffect(() => {
    // The write after Apply publishes a fresh cart snapshot. Consume its
    // matching validation once instead of making the shopper wait for it twice.
    const previous = applied.current;
    applied.current = undefined;
    const code = context.cart.discountCode;
    if (!code || !context.cart.lines.length || !context.country) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function run(discountCode: string) {
      try {
        const response = await (previous?.code === discountCode && previous.context.store === context.store &&
          previous.context.pricingKey === context.pricingKey ? previous.response : context.validate(discountCode, signal));
        if (signal.aborted || !context.isCurrent()) return;
        const result = resolve(discountCode, response);
        // A shortage prevents pricing. Keep the code for the next quote and
        // recheck it when the shopper corrects the basket.
        if (result || response.cartBlocked) {
          setChecked({ context, result });
          setRemoved(undefined);
          return;
        }
        await context.save(undefined, signal);
        if (!context.store.getState().discountCode) {
          setRemoved({ principal: context.principal, reason: response.reason ?? "That discount code is no longer valid." });
        }
      } catch {
        // A temporary validation outage leaves the code on the authoritative quote.
      }
      if (!signal.aborted) setChecked({ context });
    }
    void run(code);
    return () => controller.abort();
  }, [context]);

  // Cancel before a response or a deferred storage write can act on a previous
  // site, shopper, cart or destination. Input edits also cancel synchronously.
  useLayoutEffect(() => () => action.current?.abort(), [context]);

  function cancelApply() {
    action.current?.abort();
    applied.current = undefined;
    setSubmission(undefined);
  }

  function startAction() {
    action.current?.abort();
    applied.current = undefined;
    action.current = new AbortController();
    setSubmission({ context });
    setRemoved(undefined);
    return action.current.signal;
  }

  async function apply(rawCode: string) {
    if (!country || !cart.lines.length || cart.discountCode || !context.isCurrent()) return false;
    const signal = startAction();
    const code = rawCode.trim();
    if (!code) {
      setSubmission({ context, error: "Enter a discount code." });
      return false;
    }
    try {
      const response = await context.validate(code, signal);
      if (signal.aborted || !context.isCurrent()) return false;
      const result = resolve(code, response);
      if (!result) {
        setSubmission({ context, error: response.reason ?? "That discount code isn't valid." });
        return false;
      }
      applied.current = { context, code: result.code, response };
      await context.save(result.code, signal);
      if (store.getState().discountCode === result.code && getPrincipal() === principal) return true;
      if (!signal.aborted) setSubmission({ context, error: "Your cart changed. Check it and try again." });
    } catch {
      if (!signal.aborted) setSubmission({ context, error: "We couldn’t check this code. Try again." });
    }
    if (!signal.aborted) applied.current = undefined;
    return false;
  }

  async function remove(): Promise<boolean> {
    if (!cart.discountCode || !context.isCurrent()) return false;
    const signal = startAction();
    try {
      await context.save(undefined, signal);
      if (!store.getState().discountCode && getPrincipal() === principal) return true;
    } catch {
      // A refused write leaves the old code and its total on screen.
    }
    if (!signal.aborted) setSubmission({ context, error: "We couldn’t remove the code. Try again." });
    return false;
  }

  const current = checked?.context === context ? checked.result : undefined;
  const checkingSaved = Boolean(cart.discountCode && cart.lines.length && country && checked?.context !== context);
  const attempt = submission?.context === context ? submission : undefined;
  return {
    pendingReason: current?.pendingReason,
    activeCode: current?.pendingReason ? undefined : cart.discountCode,
    checkingSaved, checking: checkingSaved || (attempt !== undefined && !attempt.error),
    staleReason: removed?.principal === principal && !cart.discountCode ? removed?.reason : undefined,
    dismiss: () => setRemoved(undefined),
    applyError: attempt?.error, cancelApply, apply, remove
  };
}
