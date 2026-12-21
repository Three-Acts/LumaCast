import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { AuthProvider } from "@three-acts/sdk/auth/react";
import { CartProvider } from "@three-acts/sdk/commerce/react";
import { cartReview } from "./cart-review";
import { authClient } from "./session";
import { cartStore, idleCart, reviewCart, savedCart } from "./cart";

function ShoppingActions({ children }: { children: ReactNode }) {
  const status = useSyncExternalStore(cartStore.subscribe, savedCart?.getStatus ?? idleCart, idleCart);
  const { state } = status;
  const review = cartReview(status);
  const principal = useSyncExternalStore(cartStore.subscribe, cartStore.getPrincipal, () => undefined);
  if (state === "loading" || state === "combining") {
    return <p role="status" className="text-body text-ink">{review?.pending ?? "Checking your saved cart…"}</p>;
  }
  if (state === "review" || state === "load-error" || state === "cleanup-error") {
    return <button className="focus-ring text-body text-ink underline" type="button" onClick={reviewCart}>
      {review?.resume ?? "Check your saved cart"}
    </button>;
  }
  return <Fragment key={principal ?? "guest"}>{children}</Fragment>;
}

/** Each island has its own React root and shares the configured browser stores. */
export function AppProviders({ children, auth = false, shopping = false }: { children: ReactNode; auth?: boolean; shopping?: boolean }) {
  const content = import.meta.env.SITE_AUTH && auth
    ? <AuthProvider client={authClient}>{children}</AuthProvider>
    : children;
  return <CartProvider store={cartStore}>{shopping && savedCart ? <ShoppingActions>{content}</ShoppingActions> : content}</CartProvider>;
}

export default AppProviders;
