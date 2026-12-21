import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { authClient } from "../../lib/session";

const LINK_CLASS = "focus-ring text-body text-ink hover:underline";

function AccountLinkInner() {
  const { user, status } = useAuth();

  if (status === "authenticated" && user) {
    return (
      <a href="/account" className={LINK_CLASS} aria-label={`Account (${user.name})`}>
        Account
      </a>
    );
  }

  return (
    <a href="/sign-in" className={LINK_CLASS}>
      Sign in
    </a>
  );
}

/**
 * Header account link: "Account" (linking to `/account`) when signed in,
 * otherwise "Sign in". Wrapped in `AuthProvider` so it shares `authClient`/`sessionStore` with
 * every other island. `status` starts `"initializing"` during SSR and before
 * the client-side session restore resolves, which this treats the same as
 * `"anonymous"` — so the zero-JS/pre-hydration fallback is "Sign in".
 */
export function AccountLink() {
  return (
    <AuthProvider client={authClient}>
      <AccountLinkInner />
    </AuthProvider>
  );
}

export default AccountLink;
