import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { cn } from "../../lib/class-names";
import { localPath } from "../../lib/locale";
import { authClient } from "../../lib/session";
import { platformMessage } from "../../lib/platform-message";
import { fill, rich } from "../../lib/text";
import { invalidFields, useFieldErrors } from "../../lib/use-ready";
import common from "../../text/common.json";
import text from "../../text/sign-in.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/** Preserve the requested account route only when it resolves to this site's origin. */
function readNextPath(): string {
  const requested = new URLSearchParams(window.location.search).get("next");
  const account = localPath("/account");
  if (!requested?.startsWith("/")) return account;
  try {
    const target = new URL(localPath(requested), window.location.origin);
    return target.origin === window.location.origin ? target.href : account;
  } catch {
    return account;
  }
}

export function SignInFormInner({ resume = false, siteName }: { resume?: boolean; siteName?: string }) {
  const { status, user, isLoading, error, signIn, clearError } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const [found, setFound] = useState<Record<string, string>>({});
  const { errors, onEdit } = useFieldErrors(form, found);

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
    const invalid = invalidFields(event.currentTarget, common.missing);
    setFound(invalid);
    if (Object.keys(invalid).length) return;
    await signIn({ email, password });
  }

  // "initializing": the session restore is still in flight — wait rather
  // than flash the form. "authenticated": the redirect effect above is
  // about to navigate away.
  // The built HTML and the session check keep the form's space, unseen, so nothing below it moves.
  const waiting = status !== "anonymous";

  return (
    <form ref={form} method="post" onSubmit={handleSubmit} onChange={onEdit} noValidate className={cn("flex flex-col gap-lg", waiting && "invisible noscript:hidden")}>
      <Field.Root label={common.fields.email} error={errors.email} required>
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
      <Field.Root label={common.fields.password} error={errors.password} required>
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
        <summary className="link-text link-action cursor-pointer list-none [&::-webkit-details-marker]:hidden">{text.forgotPassword}</summary>
        <p className="mt-sm">
          {rich(resume ? text.resetInNewTab : text.reset, {
            link: (words) => (
              <a className="link-text font-medium" href={localPath("/contact")} target={resume ? "_blank" : undefined} rel="noopener noreferrer">
                {words}
              </a>
            )
          })}{" "}
          {text.resetNote}
        </p>
      </details>

      {import.meta.env.DEV && ( // Not visitor text: only shown by `npm run dev`.
        <Notice.Root tone="info">Seeded customers can sign in with any password locally.</Notice.Root>
      )}

      {error && <Notice.Root tone="error">{platformMessage(error)}</Notice.Root>}

      <Button.Root type="submit" disabled={waiting} loading={isLoading} className="w-full">
        {common.actions.signIn}
      </Button.Root>

      {!resume && <p className="text-center text-small text-ink">
        {siteName ? fill(text.newToSite, { siteName }) : text.newHere}{" "}
        <a href={localPath("/sign-up")} className="link-text text-ink">
          {common.actions.createAccount}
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
export function SignInForm({ siteName }: { siteName: string }) {
  return (
    <AuthProvider client={authClient}>
      <SignInFormInner siteName={siteName} />
    </AuthProvider>
  );
}

export default SignInForm;
