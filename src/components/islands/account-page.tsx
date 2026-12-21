import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { authApiPaths, sameSession, saveAccountProfile, type AuthUser, type UpdateAccountRequest } from "@three-acts/sdk/auth";
import { SignInFormInner } from "./sign-in-form";
import { shopApiPaths, type Customer, type Order } from "@three-acts/sdk/commerce";
import { cn } from "../../lib/class-names";
import { createShopperApiFetch } from "../../lib/api-client";
import { authClient } from "../../lib/session";
import { sessionStore } from "../../lib/session-store";
import { OrdersPanel, type OrderHistory } from "../account/orders-panel";
import { ProfilePanel } from "../account/profile-panel";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

const TABS = ["profile", "orders"] as const;
type Tab = (typeof TABS)[number];
type PendingCart = { token: string; cart: typeof import("../../lib/cart") };
const noCartSubscription = () => () => {};

function moveTab(event: KeyboardEvent<HTMLButtonElement>, index: number) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  let next: number;
  switch (event.key) {
    case "ArrowLeft": next = (index + TABS.length - 1) % TABS.length; break;
    case "ArrowRight": next = (index + 1) % TABS.length; break;
    case "Home": next = 0; break;
    case "End": next = TABS.length - 1; break;
    default: return;
  }
  event.preventDefault();
  document.getElementById(`account-tab-${TABS[next]}`)?.focus();
}

function tabClass(active: boolean) {
  return cn(
    "focus-ring -mb-px border-b px-md py-sm text-body transition-colors",
    active
      ? "border-ink font-medium text-ink"
      : "border-transparent text-ink underline decoration-hairline underline-offset-md hover:no-underline"
  );
}

/** A handful of pulsing bars standing in for the profile/orders chrome while the initial session restore is in flight. */
function AccountSkeleton() {
  return (
    <div aria-hidden="true" className="flex animate-pulse flex-col gap-2xl">
      <div className="flex items-center justify-between gap-md border-b border-line pb-xl">
        <div className="flex flex-col gap-xs">
          <div className="h-sm w-6xl bg-block" />
          <div className="h-lg w-7xl bg-block" />
        </div>
        <div className="h-control-sm w-6xl bg-block" />
      </div>
      <div className="flex gap-xl border-b border-line pb-sm">
        <div className="h-md w-5xl bg-block" />
        <div className="h-md w-5xl bg-block" />
      </div>
      <div className="flex max-w-narrow flex-col gap-md">
        <div className="h-control w-full bg-block" />
        <div className="h-control w-full bg-block" />
        <div className="h-control w-full bg-block" />
      </div>
    </div>
  );
}

function AccountPageInner() {
  const { status, user, signOut } = useAuth();
  const [leaving, setLeaving] = useState(false);
  const [previous, setPrevious] = useState<AuthUser | null>(null);
  const lastControl = useRef<HTMLElement | null>(null);
  if (status === "authenticated" && user !== previous) setPrevious(user);
  const account = user ?? previous;

  useEffect(() => {
    if (status === "anonymous" && !previous) window.location.replace(leaving ? "/" : "/sign-in?next=/account");
  }, [status, previous, leaving]);

  useEffect(() => {
    const control = lastControl.current;
    if (status === "authenticated" && control?.isConnected && document.activeElement === document.body) control.focus();
  }, [status]);

  async function leaveAccount() {
    setLeaving(true);
    try {
      await signOut();
    } finally {
      // A concurrent login in another tab supersedes this session's sign-out.
      if (sessionStore.getState()) setLeaving(false);
      else setPrevious(null);
    }
  }

  if (status === "initializing" || !account) return <AccountSkeleton />;
  return (
    <>
      <div hidden={!user} inert={!user} onFocusCapture={(event) => { lastControl.current = event.target; }}>
        <AuthenticatedAccount key={JSON.stringify([account.id, account.email, account.workspace, account.site])} user={account} signOut={leaveAccount} />
      </div>
      {!user && !leaving && (
        <section className="mx-auto flex max-w-narrow flex-col gap-lg">
          <h2 className="text-h3 font-medium text-ink">Sign in to continue</h2>
          <p role="status">Your session ended. Sign in with the same account to return to your changes. Switching accounts discards them.</p>
          <SignInFormInner resume />
        </section>
      )}
    </>
  );
}

function AuthenticatedAccount({ user, signOut }: { user: AuthUser; signOut: () => Promise<void> }) {
  const token = useAuth().session?.token;
  const [tab, setTab] = useState<Tab>("profile");
  const profilePanel = useRef<HTMLDivElement>(null);
  const ordersPanel = useRef<HTMLDivElement>(null);
  const profileRead = useRef<AbortController | null>(null);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [profileError, setProfileError] = useState(false);
  const [profileAttempt, setProfileAttempt] = useState(0);
  const [history, setHistory] = useState<{ token: string; result: OrderHistory }>();
  const [ordersAttempt, setOrdersAttempt] = useState(0);
  const [signingOut, setSigningOut] = useState(false);
  const [pendingCart, setPendingCart] = useState<PendingCart>();
  const [savedFor, setSavedFor] = useState<string>();
  const cart = pendingCart?.token === token ? pendingCart?.cart : undefined;
  const cartState = useSyncExternalStore(cart?.cartStore.subscribe ?? noCartSubscription,
    () => cart?.savedCart?.getStatus().state, () => undefined);
  const cartWait = cartState === "saving" || cartState === "save-error" || cartState === "conflict";
  // A retry from the site-wide notice can resolve this warning independently.
  if (pendingCart && !cartWait) setPendingCart(undefined);
  const signOutAttempt = useRef(0);
  const signOutButton = useRef<HTMLButtonElement>(null);
  const retryButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (cartWait && (document.activeElement === signOutButton.current || document.activeElement === document.body)) {
      retryButton.current?.focus();
    } else if (!cartWait && savedFor === token && token && document.activeElement === document.body) {
      signOutButton.current?.focus();
    }
  }, [cartWait, cartState, savedFor, token]);

  const apiFetch = useMemo(() => createShopperApiFetch(user.id), [user.id]);

  useEffect(() => {
    if (!token) return;
    const request = new AbortController();
    const nameAtRead = sessionStore.getState()?.user.name;
    profileRead.current = request;
    const { signal } = request;

    apiFetch<{ customer: Customer }>(authApiPaths.account(), { signal })
      .then(({ customer }) => {
        const current = sessionStore.getState();
        if (signal.aborted || current?.token !== token) return;
        setProfileError(!customer?.id);
        if (!customer?.id) return;
        // A first read can still be in flight when another tab saves a name.
        const renamed = current.user.customerId === customer.id && nameAtRead !== current.user.name;
        setCustomer(renamed ? { ...customer, name: current.user.name } : customer);
      })
      .catch(() => {
        if (!signal.aborted && sessionStore.getToken() === token) setProfileError(true);
      });

    return () => request.abort();
  }, [apiFetch, token, profileAttempt]);

  // A renewed session may belong to the same shopper and keep their profile draft mounted.
  useEffect(() => {
    if (!token || !import.meta.env.SITE_ORDER_HISTORY) return;
    const request = new AbortController();
    const { signal } = request;
    const finish = (result: OrderHistory) => {
      if (!signal.aborted && sessionStore.getToken() === token) setHistory({ token, result });
    };
    apiFetch<{ orders: Order[] }>(shopApiPaths.orders(), { signal })
      .then(({ orders }) => finish(Array.isArray(orders) ? { status: "loaded", orders } : { status: "error" }))
      .catch(() => finish({ status: "error" }));
    return () => request.abort();
  }, [apiFetch, token, ordersAttempt]);

  // Other tabs publish the verified display name on the same bearer. Dirty
  // profile fields layer their edits over these saved values.
  const previousName = useRef({ token, name: user.name });
  useEffect(() => {
    const before = previousName.current;
    previousName.current = { token, name: user.name };
    if (!token || before.token !== token || before.name === user.name || !customer) return;
    profileRead.current?.abort();
    setProfileError(false);
    setCustomer((current) => current && { ...current, name: user.name });
  }, [customer, token, user.name]);

  async function saveProfile(input: UpdateAccountRequest) {
    const captured = sessionStore.getState();
    if (!captured || captured.token !== token || captured.user.id !== user.id) throw new Error("Your session changed. Try again.");
    const response = await saveAccountProfile(sessionStore, apiFetch, input);
    if (!sameSession(sessionStore.getState(), captured)) throw new Error("Your session changed. Check your profile before trying again.");
    profileRead.current?.abort();
    setProfileError(false);
    setCustomer(response.customer);
  }

  async function retryCart() {
    if (!cart?.savedCart || !token || sessionStore.getToken() !== token) return;
    if (cart.savedCart.getStatus().state === "conflict") {
      cart.reviewCart();
      return;
    }
    if (cart.savedCart.getStatus().state !== "save-error") return;
    // A retry saves only. It never resumes an earlier request to sign out.
    const attempt = ++signOutAttempt.current;
    const result = await cart.savedCart.retry();
    if (result.ok && attempt === signOutAttempt.current && sessionStore.getToken() === token) setSavedFor(token);
  }

  async function handleSignOut(discard = false) {
    if (!token || sessionStore.getToken() !== token || sessionStore.getState()?.user.id !== user.id) return;
    const attempt = ++signOutAttempt.current;
    setSavedFor(undefined);
    if (!discard && import.meta.env.SITE_COMMERCE && import.meta.env.PUBLIC_SAVED_CART === "true") {
      const cart = await import("../../lib/cart").catch(() => undefined);
      if (attempt !== signOutAttempt.current || sessionStore.getToken() !== token) return;
      const state = cart?.savedCart?.getStatus().state;
      if (cart && (state === "saving" || state === "save-error" || state === "conflict")) {
        setPendingCart({ token, cart });
        if (state !== "saving") return;
        const saved = await cart.flushCart();
        if (!saved || attempt !== signOutAttempt.current || sessionStore.getToken() !== token) return;
      }
    }
    setPendingCart(undefined);
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      if (sessionStore.getState()) setSigningOut(false);
    }
  }

  return (
    <div className="flex flex-col gap-2xl">
      <div className="flex flex-wrap items-center justify-between gap-md border-b border-line pb-xl">
        <div>
          <p className="text-small text-ink">Signed in as</p>
          <p className="wrap-anywhere text-h3 font-medium text-ink">{user.name}</p>
        </div>
        <div className="flex flex-wrap items-center gap-sm">
          {(cartWait || (token && savedFor === token)) && <p className="w-full text-small" role="status">
            {cartState === "saving" ? "Saving your cart…" : cartWait
              ? "Your latest cart changes may be lost if you sign out." : "Cart saved. You’re still signed in."}
          </p>}
          {cartWait && cartState !== "saving" && <Button.Root ref={retryButton} size="sm" onClick={retryCart}>
            {cartState === "conflict" ? "Review carts" : "Try saving again"}
          </Button.Root>}
          {cartWait && <Button.Root variant="ghost" size="sm" onClick={() => {
            signOutAttempt.current++;
            setPendingCart(undefined);
            signOutButton.current?.focus();
          }}>Stay signed in</Button.Root>}
          <Button.Root ref={signOutButton} variant="secondary" size="sm" onClick={() => handleSignOut(cartWait)} loading={signingOut}>
            {cartWait ? "Sign out anyway" : "Sign out"}
          </Button.Root>
        </div>
      </div>

      {import.meta.env.SITE_ORDER_HISTORY && (
        <div role="tablist" aria-label="Account sections" className="flex gap-xs border-b border-line">
          {TABS.map((id, index) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`account-tab-${id}`}
              aria-selected={tab === id}
              aria-controls={`account-panel-${id}`}
              tabIndex={tab === id ? 0 : -1}
              onFocus={() => setTab(id)}
              onClick={(event) => event.currentTarget.focus()}
              onKeyDown={(event) => moveTab(event, index)}
              className={tabClass(tab === id)}
            >
              {id === "profile" ? "Profile" : "Orders"}
            </button>
          ))}
        </div>
      )}

      <div
        ref={profilePanel}
        id="account-panel-profile"
        role={import.meta.env.SITE_ORDER_HISTORY ? "tabpanel" : undefined}
        aria-labelledby={import.meta.env.SITE_ORDER_HISTORY ? "account-tab-profile" : undefined}
        tabIndex={import.meta.env.SITE_ORDER_HISTORY ? 0 : -1}
        className="focus-ring"
        hidden={tab !== "profile"}
      >
        {profileError && (
          <Notice.Root tone="error" className={customer ? "mb-xl" : undefined}>
            We couldn’t load your profile.
            <Button.Root
              className="ml-sm"
              size="sm"
              variant="secondary"
              onClick={() => {
                profilePanel.current?.focus();
                setProfileError(false);
                setProfileAttempt((attempt) => attempt + 1);
              }}
            >
              Retry
            </Button.Root>
          </Notice.Root>
        )}
        {(!profileError || customer) && (
          <ProfilePanel key={customer?.id ?? "pending"} email={user.email} customer={customer} onSave={saveProfile} />
        )}
      </div>
      {import.meta.env.SITE_ORDER_HISTORY && (
        <div
          ref={ordersPanel}
          id="account-panel-orders"
          role="tabpanel"
          aria-labelledby="account-tab-orders"
          tabIndex={0}
          className="focus-ring"
          hidden={tab !== "orders"}
        >
          <OrdersPanel
            history={history && history.token === token ? history.result : { status: "loading" }}
            onRetry={() => {
              ordersPanel.current?.focus();
              setHistory(undefined);
              setOrdersAttempt((attempt) => attempt + 1);
            }}
          />
        </div>
      )}
    </div>
  );
}

/**
 * `/account` client route's one island. Wrapped in `AuthProvider` so it
 * shares `authClient`/`sessionStore` with every other island — signing out
 * here updates the header's `AccountLink` before the redirect to `/` fires.
 */
export function AccountPage() {
  return (
    <AuthProvider client={authClient}>
      <AccountPageInner />
    </AuthProvider>
  );
}

export default AccountPage;
