import { useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { shopApiPaths, type AcceptedQuote, type QuoteChangeDetails, type QuoteRequest, type QuoteResponse } from "@three-acts/sdk/commerce";
import { apiFetch } from "../../lib/api-client";

export const SHIPPING_METHOD = "domestic";

export type PriceReview = QuoteChangeDetails & { previous: QuoteResponse; confirmLabel: string; cartChanged?: boolean };

type QuoteState =
  | { status: "idle" | "loading" }
  | { status: "ready"; quote: QuoteResponse; acceptedQuote: AcceptedQuote; change?: PriceReview }
  | { status: "error"; message: string; unavailable?: boolean };

function ready(quote: QuoteResponse, change?: PriceReview): Extract<QuoteState, { status: "ready" | "error" }> {
  const total = quote?.breakdown?.total;
  const totalMinor = Math.round(total * 100);
  if (!/^[a-f0-9]{64}$/.test(quote?.revision) || !/^[A-Z]{3}$/.test(quote?.currency) ||
      !Array.isArray(quote.pricedLines) || !Number.isSafeInteger(totalMinor) || totalMinor < 0 ||
      total !== totalMinor / 100 || quote.currency !== quote.breakdown.currency) {
    return { status: "error", message: "We couldn’t verify the store’s prices. Please try again." };
  }
  const acceptedQuote = { revision: quote.revision, currency: quote.currency, totalMinor };
  return { status: "ready", quote, acceptedQuote, change };
}

export function useCartQuote(
  input: QuoteRequest, removeDiscount?: () => Promise<boolean>
): QuoteState & { retry: () => void; reviewChange: (error: unknown) => boolean } {
  const body = input.lines.length && input.country ? JSON.stringify(input) : undefined;
  const [attempt, retry] = useReducer((value: number) => value + 1, 0);
  const request = useMemo(() => ({ body, attempt }), [body, attempt]);
  const active = useRef<typeof request | undefined>(undefined);
  const replacement = useRef<{ body: string; review: PriceReview } | undefined>(undefined);
  const previousQuote = useRef<{ body?: string; quote: QuoteResponse } | undefined>(undefined);
  const [settled, setSettled] = useState<{
    request: typeof request;
    state: Extract<QuoteState, { status: "ready" | "error" }>;
  }>();

  useLayoutEffect(() => {
    const next = replacement.current;
    replacement.current = undefined;
    if (!request.body) return;
    active.current = request;
    const controller = new AbortController();
    // Removing an expired discount changes the request. Reuse its authoritative
    // replacement only for that exact cart and destination.
    const change = next?.body === request.body ? next.review : undefined;
    const response = change ? Promise.resolve(change.quote) : apiFetch<QuoteResponse>(shopApiPaths.quote(), {
      method: "POST",
      body: request.body,
      signal: controller.signal
    });
    void response.then(
      (quote) => {
        if (!controller.signal.aborted) {
          const state = ready(quote, change);
          if (state.status === "ready") {
            // A second tab can edit this cart even after a failed quote. Keep
            // the last displayed lines through the failure for comparison.
            const previous = previousQuote.current;
            if (previous && !change) {
              if (cartChanged(previous.quote, quote)) {
                state.change = { previous: previous.quote, quote, discountRemoved: false, cartChanged: true, confirmLabel: "Confirm updated cart" };
              } else if (previous.body === request.body && previous.quote.revision !== quote.revision) {
                state.change = priceReview(previous.quote, quote);
              }
            }
            previousQuote.current = { body: request.body, quote };
          }
          setSettled({ request, state });
        }
      },
      (error: unknown) => {
        if (!controller.signal.aborted) {
          const unavailable = error instanceof ApiRequestError && error.code === "payment_unavailable";
          const message = error instanceof ApiRequestError && error.kind === "api" && (unavailable || (error.status ?? 500) < 500)
            ? error.message
            : "The store didn’t respond with a total. Try again in a moment.";
          setSettled({ request, state: { status: "error", message, unavailable } });
        }
      }
    );
    return () => {
      active.current = undefined;
      controller.abort();
    };
  }, [request]);

  function reviewChange(error: unknown) {
    if (!(error instanceof ApiRequestError) || error.code !== "quote_changed") return false;
    if (active.current !== request) return true;
    const details = error.details as Partial<QuoteChangeDetails> | undefined;
    if (!details?.quote || settled?.state.status !== "ready" || ready(details.quote).status !== "ready") {
      retry();
      return false;
    }
    const { quote, discountRemoved = false } = details;
    const review = priceReview(settled.state.quote, quote, discountRemoved);
    if (discountRemoved && input.discountCode && removeDiscount) {
      replacement.current = { body: JSON.stringify({ ...input, discountCode: undefined }), review };
      // Don't offer the stale total again while the cart write is queued.
      setSettled(undefined);
      void removeDiscount().then((removed) => {
        if (removed || active.current !== request) return;
        replacement.current = undefined;
        setSettled({ request, state: {
          status: "error", message: "We couldn’t remove the old discount. Review your cart and try again."
        } });
      });
    } else {
      previousQuote.current = { body: request.body, quote };
      setSettled({ request, state: ready(quote, review) });
    }
    return true;
  }

  if (!body) return { status: "idle", retry, reviewChange };
  if (settled?.request !== request) return { status: "loading", retry, reviewChange };
  return { ...settled.state, retry, reviewChange };
}

function priceReview(previous: QuoteResponse, quote: QuoteResponse, discountRemoved = false): PriceReview {
  const sameTotal = quote.currency === previous.currency && quote.breakdown.total === previous.breakdown.total;
  return { previous, quote, discountRemoved, confirmLabel: sameTotal ? "Confirm updated prices" : "Confirm new total" };
}

function cartChanged(previous: QuoteResponse, quote: QuoteResponse): boolean {
  const items = new Map(previous.pricedLines.map((line) => [line.slug, line]));
  return items.size !== quote.pricedLines.length || quote.pricedLines.some((line) => {
    const prior = items.get(line.slug);
    return !prior || prior.sku !== line.sku || prior.quantity !== line.quantity;
  });
}
