import { useEffect, useReducer, useState, useSyncExternalStore } from "react";
import { authApiPaths } from "@three-acts/sdk/auth";
import { shopApiPaths, type Customer, type QuoteDestination } from "@three-acts/sdk/commerce";
import { apiFetch, createShopperApiFetch } from "../../lib/api-client";
import { sessionStore } from "../../lib/session-store";
import text from "../../text/cart.json";
import { countryChoice } from "./countries";

/** The pinned SDK release is older than `collection`, so its types don't have it yet. */
type ShopDestination = QuoteDestination & { collection?: boolean };

export function useShopDestination(enabled = true) {
  const [attempt, retry] = useReducer((previous: number) => previous + 1, 0);
  const [result, setResult] = useState<{ attempt: number; policy?: ShopDestination }>();
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    void apiFetch<ShopDestination>(shopApiPaths.quote(), { signal: controller.signal }).then(
      (policy) => {
        if (!controller.signal.aborted) setResult({ attempt, policy });
      },
      () => {
        if (!controller.signal.aborted) setResult({ attempt });
      }
    );
    return () => controller.abort();
  }, [attempt, enabled]);

  const settled = result?.attempt === attempt ? result : undefined;
  const policy = settled?.policy;
  const chosenCountry = typeof window === "undefined" ? undefined
    : countryChoice(new URLSearchParams(window.location.search).get("country"));
  return {
    defaultCountry: countryChoice(policy?.defaultCountry) ?? "",
    chosenCountry,
    delivery: policy?.delivery === true,
    /** The shop delivers, and the buyer may collect instead. */
    collection: policy?.delivery === true && policy.collection === true,
    loading: enabled && !settled,
    error: settled && !policy ? text.country.failed : undefined,
    retry
  };
}

/** Checkout gets the profile alongside the rest of the form. Cart only needs its country. */
export function useCartDestination(enabled: boolean) {
  const destination = useShopDestination(enabled);
  const session = useSyncExternalStore(sessionStore.subscribe, sessionStore.getState, () => null);
  const userId = enabled ? session?.user.id : undefined;
  const [saved, setSaved] = useState<{ userId: string; country?: string }>();
  const [choice, setChoice] = useState<{ userId?: string; country: string }>();

  useEffect(() => {
    if (!import.meta.env.SITE_AUTH || !userId) return;
    const controller = new AbortController();
    void createShopperApiFetch(userId)<{ customer: Customer }>(authApiPaths.account(), { signal: controller.signal }).then(
      ({ customer }) => {
        if (!controller.signal.aborted) setSaved({ userId, country: customer.country });
      },
      () => {
        if (!controller.signal.aborted) setSaved({ userId });
      }
    );
    return () => controller.abort();
  }, [userId]);

  const manual = choice?.userId === userId ? choice?.country : undefined;
  const profile = userId && saved?.userId === userId ? saved.country : undefined;
  const unsupported = !manual && profile && !countryChoice(profile);
  const loading = destination.loading || Boolean(!manual && userId && saved?.userId !== userId);
  const country = loading || destination.error ? "" :
    manual ?? (profile ? countryChoice(profile) ?? "" : destination.defaultCountry);
  return {
    ...destination, country, loading,
    hint: unsupported ? text.country.unsupported : undefined,
    chooseCountry: (code: string) => setChoice({ userId, country: code }),
    checkoutPath: manual ? `/checkout?country=${encodeURIComponent(manual)}` : "/checkout"
  };
}
