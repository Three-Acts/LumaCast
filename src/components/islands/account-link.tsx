import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { authClient } from "../../lib/session";
import { currentPage, localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import { actions, header } from "../../text/common.json";

const LINK_CLASS = "link-plain link-mark whitespace-nowrap text-body text-ink";

function AccountLinkInner({ path }: { path: string }) {
  const { user, status } = useAuth();

  if (status === "authenticated" && user) {
    return (
      <a href={localPath("/account")} aria-current={currentPage("/account", path)} className={LINK_CLASS} aria-label={fill(header.accountFor, { name: user.name })}>
        {header.account}
      </a>
    );
  }

  return (
    <a href={localPath("/sign-in")} aria-current={currentPage("/sign-in", path)} className={LINK_CLASS}>
      {actions.signIn}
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
export function AccountLink({ path }: { path: string }) {
  return (
    <AuthProvider client={authClient}>
      <AccountLinkInner path={path} />
    </AuthProvider>
  );
}

export default AccountLink;
