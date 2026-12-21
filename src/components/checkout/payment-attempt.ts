import { ApiRequestError } from "@three-acts/sdk";
import { startCheckout, type CheckoutRequest, type CheckoutResult } from "@three-acts/sdk/commerce";
import { siteStorageScope } from "../../lib/website-env";
import { isPurchaseSnapshot, snapshotPurchase, type CartCleanup, type PurchaseSnapshot } from "./purchased-lines";

const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const digestPattern = /^[0-9a-f]{64}$/;
const MAX_RECENT_PAYMENTS = 5;
const PAYMENT_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const markerKey = `three-acts:payment-in-progress:v1${siteStorageScope}`;
const markerLifetime = 45 * 60_000;
const STORAGE_REQUIRED = "Enable session storage in this browser to continue to payment and verify your order on return.";

export class PaymentBindingError extends Error {}

type CheckoutAttempt = {
  idempotencyKey: string;
  cartUpdatedAt: string;
  requestDigest: string;
  attemptId?: string;
  startedAt?: number;
  opened?: boolean;
  snapshot?: PurchaseSnapshot;
};

export type BoundPayment = Omit<CheckoutAttempt, "requestDigest" | "attemptId"> & {
  attemptId: string;
  savedAt: number;
  replaced?: boolean;
  settled?: boolean;
  cleanup?: CartCleanup;
};
type CheckoutState = { retry?: CheckoutAttempt; payments: BoundPayment[] };

function storageKey(ownerId: string | undefined): string {
  const principal = ownerId ? `shopper:${encodeURIComponent(ownerId)}` : "guest";
  return `three-acts:checkout:v1${siteStorageScope}:${principal}`;
}

// An opener can copy sessionStorage to a child window. The Navigation API
// hides older entries across a provider redirect, so an entry key cannot
// establish same-tab continuity. Reject a copied, newly opened context.
function originalTab(opened: boolean | undefined) {
  return !window.opener || opened === true;
}

function isRetry(value: unknown): value is CheckoutAttempt {
  if (!value || typeof value !== "object") return false;
  const attempt = value as Partial<CheckoutAttempt>;
  return isPaymentAttemptId(attempt.idempotencyKey)
    && typeof attempt.cartUpdatedAt === "string"
    && typeof attempt.requestDigest === "string" && digestPattern.test(attempt.requestDigest)
    && (attempt.attemptId === undefined || isPaymentAttemptId(attempt.attemptId))
    && (attempt.snapshot === undefined || isPurchaseSnapshot(attempt.snapshot))
    && originalTab(attempt.opened)
    && (attempt.startedAt === undefined || (typeof attempt.startedAt === "number" && attempt.startedAt > Date.now() - PAYMENT_RETENTION_MS));
}

function isRecentPayment(value: unknown, cutoff: number): value is BoundPayment {
  if (!value || typeof value !== "object") return false;
  const payment = value as Partial<BoundPayment>;
  return isPaymentAttemptId(payment.idempotencyKey)
    && isPaymentAttemptId(payment.attemptId)
    && typeof payment.cartUpdatedAt === "string"
    && (payment.snapshot === undefined || isPurchaseSnapshot(payment.snapshot))
    && originalTab(payment.opened)
    && typeof payment.savedAt === "number" && payment.savedAt > cutoff;
}

function readState(ownerId: string | undefined): CheckoutState {
  try {
    const raw = window.sessionStorage.getItem(storageKey(ownerId));
    const stored = raw ? JSON.parse(raw) as Partial<CheckoutState> | null : null;
    const cutoff = Date.now() - PAYMENT_RETENTION_MS;
    return {
      retry: isRetry(stored?.retry) ? stored.retry : undefined,
      payments: Array.isArray(stored?.payments)
        ? stored.payments.filter((value) => isRecentPayment(value, cutoff)).slice(0, MAX_RECENT_PAYMENTS)
        : []
    };
  } catch {
    return { payments: [] };
  }
}

function storeState(ownerId: string | undefined, state: CheckoutState): boolean {
  try {
    const storage = window.sessionStorage;
    const key = storageKey(ownerId);
    const value = JSON.stringify(state);
    storage.setItem(key, value);
    return storage.getItem(key) === value;
  } catch {
    return false;
  }
}

export function isPaymentAttemptId(value: unknown): value is string {
  return typeof value === "string" && uuidV4.test(value);
}

/** The exact request is matched by digest. No contact, billing or order notes go into storage. */
export async function preparePaymentAttempt(
  input: CheckoutRequest,
  ownerId: string | undefined,
  cartUpdatedAt: string
): Promise<CheckoutAttempt> {
  const snapshot = snapshotPurchase(input.lines, cartUpdatedAt);
  const bytes = new TextEncoder().encode(JSON.stringify(input));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const requestDigest = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
  const state = readState(ownerId);
  const previous = state.retry;
  const attempt = previous?.requestDigest === requestDigest
    ? previous
    : {
      idempotencyKey: crypto.randomUUID(), requestDigest, cartUpdatedAt,
      startedAt: Date.now(), opened: Boolean(window.opener), snapshot
    };
  if (!storeState(ownerId, { ...state, retry: attempt })) throw new Error(STORAGE_REQUIRED);
  return attempt;
}

// Only time and the opaque cart timestamp cross tabs. They cannot identify
// a shopper, establish a payment binding or authorize a cart mutation.
function paymentMarker(attempt: CheckoutAttempt | BoundPayment) {
  return JSON.stringify({ startedAt: attempt.startedAt, updatedAt: attempt.cartUpdatedAt });
}

export function outstandingMarker(): string | undefined {
  try {
    const marker = window.localStorage.getItem(markerKey);
    if (!marker) return;
    const { startedAt, updatedAt } = JSON.parse(marker);
    if (typeof startedAt === "number" && typeof updatedAt === "string" &&
        startedAt <= Date.now() && Date.now() - startedAt < markerLifetime) return marker;
  } catch { /* The binding can still work when the browser blocks local storage. */ }
}

function clearMarker(attempt: CheckoutAttempt | BoundPayment) {
  try {
    if (outstandingMarker() === paymentMarker(attempt)) window.localStorage.removeItem(markerKey);
  } catch { /* A leftover warning expires independently of the binding. */ }
}

export async function startBoundCheckout(
  request: Parameters<typeof startCheckout>[0], input: CheckoutRequest, attempt: CheckoutAttempt
): Promise<CheckoutResult> {
  try {
    window.localStorage.setItem(markerKey, paymentMarker(attempt));
  } catch { /* Optional cross-tab warning, never a credential. */ }
  try {
    return await startCheckout(request, input, attempt);
  } catch (error) {
    if (error instanceof ApiRequestError && error.kind === "api" && error.status === 409) {
      if (error.code === "payment_reconciliation_required" || error.code === "payment_credentials_changed") {
        const attemptId = (error.details as { attemptId?: unknown } | null)?.attemptId;
        if (isPaymentAttemptId(attemptId)) return { payment: { attemptId, status: "pending" } };
        throw new Error("Please don’t pay again. Contact support to check whether your payment started.");
      }
      if (error.code === "idempotency_conflict") {
        throw new Error("Your details changed. Check your previous payment before trying again.");
      }
    }
    if (error instanceof ApiRequestError && error.kind === "api" &&
        (error.status === 400 || ["quote_changed", "cart_changed", "fulfillment_changed", "payment_unavailable"].includes(error.code))) {
      clearMarker(attempt);
    }
    throw error;
  }
}

export function bindPaymentAttempt(ownerId: string | undefined, attempt: CheckoutAttempt, attemptId: string): void {
  const state = readState(ownerId);
  const { idempotencyKey, cartUpdatedAt } = attempt;
  const existing = state.payments.find((payment) => payment.attemptId === attemptId);
  if (!isPaymentAttemptId(attemptId) || (attempt.attemptId && attempt.attemptId !== attemptId) ||
      (existing && existing.idempotencyKey !== idempotencyKey)) {
    throw new Error("The payment service returned an invalid payment reference.");
  }
  const binding = existing ?? {
    idempotencyKey, cartUpdatedAt, attemptId, savedAt: Date.now(),
    startedAt: attempt.startedAt, opened: attempt.opened, snapshot: attempt.snapshot
  };
  const payments = [binding, ...state.payments.filter((payment) => payment.attemptId !== attemptId)].slice(0, MAX_RECENT_PAYMENTS);
  const retry = state.retry?.idempotencyKey === idempotencyKey ? { ...attempt, attemptId } : state.retry;
  if (!storeState(ownerId, { retry, payments })) {
    throw new PaymentBindingError(STORAGE_REQUIRED);
  }
}

export function readPaymentAttempt(ownerId: string | undefined, attemptId?: string) {
  const { payments } = readState(ownerId);
  return attemptId === undefined ? payments[0] : payments.find((payment) => payment.attemptId === attemptId);
}

export function outstandingPayment(ownerId: string | undefined) {
  return readState(ownerId).payments.find((payment) => !payment.replaced && (!payment.settled || payment.cleanup === "retry"));
}

export function paymentWarning(ownerId: string | undefined) {
  const marker = outstandingMarker();
  if (!marker) return;
  const state = readState(ownerId);
  if (state.payments.some((payment) => paymentMarker(payment) === marker)) return;
  return state.retry && paymentMarker(state.retry) === marker ? "here" : "other";
}

function updateBinding(ownerId: string | undefined, attemptId: string, change: Partial<BoundPayment>) {
  const state = readState(ownerId);
  const previous = state.payments.find((payment) => payment.attemptId === attemptId);
  if (!previous) return false;
  const payments = state.payments.map((item) => item === previous ? { ...item, ...change } : item);
  const retry = state.retry?.attemptId === attemptId ? undefined : state.retry;
  return storeState(ownerId, { retry, payments });
}

export function replacePaymentAttempt(ownerId: string | undefined, attemptId: string) {
  const previous = readPaymentAttempt(ownerId, attemptId);
  if (!previous || previous.settled) return false;
  return updateBinding(ownerId, attemptId, { replaced: true });
}

export function settlePaymentAttempt(ownerId: string | undefined, attemptId: string, cleanup?: CartCleanup) {
  const previous = readPaymentAttempt(ownerId, attemptId);
  if (!previous) return;
  clearMarker(previous);
  updateBinding(ownerId, attemptId, { settled: true, cleanup });
}

export function paymentStatusPath(attemptId: string): string {
  return `/checkout/complete?${new URLSearchParams({ attempt: attemptId })}`;
}

/** The provider and its allowed host are selected in the API. The browser accepts only safe HTTPS URLs. */
export function safePaymentRedirect(value: unknown): string | undefined {
  if (typeof value !== "string" || !/^https:\/\//i.test(value) || /[\s\\]/.test(value)) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return undefined;
    return url.href;
  } catch {
    return undefined;
  }
}
