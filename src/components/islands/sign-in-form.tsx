import { useEffect, useState, type SubmitEvent } from "react";
import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { authClient } from "../../lib/session";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/** Preserve the requested account route only when it resolves to this site's origin. */
function readNextPath(): string {
  const requested = new URLSearchParams(window.location.search).get("next");
  if (!requested?.startsWith("/")) return "/account";
  try {
    const target = new URL(requested, window.location.origin);
    if (target.origin === window.location.origin) return target.href;
  } catch {
    return "/account";
  }
  return "/account";
}

export function SignInFormInner({ resume = false }: { resume?: boolean }) {
  const { status, user, isLoading, error, signIn, clearError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  // Already signed in (session restored, or a fresh sign-in just succeeded):
  // leave immediately rather than showing the form.
  useEffect(() => {
    if (!resume && status === "authenticated" && user) {
      window.location.assign(readNextPath());
    }
  }, [status, user, resume]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    await signIn({ email, password });
  }

  // "initializing": the session restore is still in flight — wait rather
  // than flash the form. "authenticated": the redirect effect above is
  // about to navigate away.
  if (status !== "anonymous") {
    return null;
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-lg">
      <Field.Root label="Email" required>
        <Field.Input
          type="email"
          autoFocus={resume}
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field.Root>
      <Field.Root label="Password" required>
        <Field.Input
          type="password"
          name="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field.Root>

      <details className="text-small text-ink">
        <summary className="focus-ring cursor-pointer py-xs underline underline-offset-sm">Forgot password?</summary>
        <p className="mt-sm">
          <a className="focus-ring font-medium underline underline-offset-sm" href="/contact" target={resume ? "_blank" : undefined} rel="noopener noreferrer">
            Contact support{resume ? " (opens in a new tab)" : ""}
          </a> with
          your account email to request a reset. If your account uses a password here, support can email you a link
          that works once for one hour. If another service manages your sign-in, reset your password there.
        </p>
      </details>

      {import.meta.env.DEV && (
        <Notice.Root tone="info">Seeded customers can sign in with any password locally.</Notice.Root>
      )}

      {error && <Notice.Root tone="error">{error}</Notice.Root>}

      <Button.Root type="submit" loading={isLoading} className="w-full">
        Sign in
      </Button.Root>

      {!resume && <p className="text-center text-small text-ink">
        New to Three Acts?{" "}
        <a href="/sign-up" className="focus-ring text-ink underline decoration-hairline underline-offset-sm hover:no-underline">
          Create an account
        </a>
      </p>}
    </form>
  );
}

/**
 * `/sign-in` client route's one island. Wrapped in `AuthProvider` so it shares `authClient`/`sessionStore` with
 * every other island — signing in here updates the header's `AccountLink`
 * immediately.
 */
export function SignInForm() {
  return (
    <AuthProvider client={authClient}>
      <SignInFormInner />
    </AuthProvider>
  );
}

export default SignInForm;
