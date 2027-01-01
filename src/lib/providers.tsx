import { Fragment, useSyncExternalStore, type ReactNode } from "react";
import { AuthProvider } from "@three-acts/sdk/auth/react";
import { CartProvider } from "@three-acts/sdk/commerce/react";
import { useShowFooter } from "./use-show-footer";
import { cartReview } from "./cart-review";
import { authClient } from "./session";
import { cartStore, idleCart, reviewCart, savedCart } from "./cart";
import text from "../text/saved-cart.json";

function ShoppingActions({ children }: { children: ReactNode }) {
  const status = useSyncExternalStore(cartStore.subscribe, savedCart?.getStatus ?? idleCart, idleCart);
  const { state } = status;
  const review = cartReview(status);
  const principal = useSyncExternalStore(cartStore.subscribe, cartStore.getPrincipal, () => undefined);
  // These wait for the shopper, so the page has nothing more to add.
  const asking = state === "review" || state === "load-error" || state === "cleanup-error";
  useShowFooter(asking);
  if (state === "loading" || state === "combining") {
    return <p role="status" className="text-body text-ink">{review?.pending ?? text.checking}</p>;
  }
  if (asking) {
    return <button className="link-text text-body text-ink" type="button" onClick={reviewCart}>
      {review?.resume ?? text.check}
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
