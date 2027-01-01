import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { AuthProvider, useAuth } from "@three-acts/sdk/auth/react";
import { cn } from "../../lib/class-names";
import { localPath } from "../../lib/locale";
import { authClient } from "../../lib/session";
import { platformMessage } from "../../lib/platform-message";
import { rich } from "../../lib/text";
import { invalidFields, useFieldErrors } from "../../lib/use-ready";
import common from "../../text/common.json";
import text from "../../text/sign-up.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/** The exact message `@three-acts/sdk/auth`'s client produces for a 409 (see `packages/auth/src/client.ts`'s `friendlyMessage`) — used to add a "sign in instead" link on top of the generic error notice. */
// Not visitor text: the SDK writes this message, and it is only compared here.
const EMAIL_TAKEN_MESSAGE = "An account with this email already exists.";

function SignUpFormInner() {
  const { status, user, isLoading, error, signUp, clearError } = useAuth();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [marketingOptIn, setMarketingOptIn] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const [found, setFound] = useState<Record<string, string>>({});
  const { errors, onEdit } = useFieldErrors(form, found, { password: "confirm-password" });

  useEffect(() => {
    if (status === "authenticated" && user) {
      window.location.assign(localPath("/account"));
    }
  }, [status, user]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearError();
    const invalid = {
      ...invalidFields(event.currentTarget, { name: common.missing.fullName, email: common.missing.email }),
      ...(password.length < 8 && { password: common.missing.newPassword }),
      ...(password !== confirmPassword && { "confirm-password": text.passwordMismatch })
    };
    setFound(invalid);
    if (Object.keys(invalid).length) return;
    await signUp({ name, email, password, marketingOptIn });
  }

  // The built HTML and the session check keep the form's space, unseen, so nothing below it moves.
  const waiting = status !== "anonymous";

  return (
    <form ref={form} method="post" onSubmit={handleSubmit} onChange={onEdit} noValidate className={cn("flex flex-col gap-lg", waiting && "invisible noscript:hidden")}>
      <Field.Root label={common.fields.fullName} error={errors.name} required>
        <Field.Input
          name="name"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field.Root>
      <Field.Root label={common.fields.email} error={errors.email} required>
        <Field.Input
          type="email"
          name="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field.Root>
      <Field.Root label={common.fields.password} error={errors.password} required hint={text.passwordHint}>
        <Field.Input
          type="password"
          name="password"
          autoComplete="new-password"
          minLength={8}
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field.Root>
      <Field.Root label={common.fields.confirmPassword} error={errors["confirm-password"]} required>
        <Field.Input
          type="password"
          name="confirm-password"
          autoComplete="new-password"
          required
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
        />
      </Field.Root>
      <Field.Checkbox
        label={common.emailPreference}
        checked={marketingOptIn}
        onChange={(event) => setMarketingOptIn(event.target.checked)}
      />

      {error && (
        <Notice.Root tone="error">
          {error === EMAIL_TAKEN_MESSAGE ? rich(text.emailTaken, {
            signIn: (words) => (
              <a href={localPath("/sign-in")} className="link-text text-ink">
                {words}
              </a>
            ),
            contact: (words) => (
              <a href={localPath("/contact")} className="link-text text-ink">
                {words}
              </a>
            )
          }) : platformMessage(error)}
        </Notice.Root>
      )}

      <Button.Root type="submit" disabled={waiting} loading={isLoading} className="w-full">
        {text.submit}
      </Button.Root>

      <p className="text-center text-small text-ink">
        {text.haveAccount}{" "}
        <a href={localPath("/sign-in")} className="link-text text-ink">
          {common.actions.signIn}
        </a>
      </p>
    </form>
  );
}

/**
 * `/sign-up` client route's one island. Wrapped in `AuthProvider` so it
 * shares `authClient`/`sessionStore` with every other island; a successful
 * sign-up updates the header's `AccountLink` before the redirect to
 * `/account` fires.
 */
export function SignUpForm() {
  return (
    <AuthProvider client={authClient}>
      <SignUpFormInner />
    </AuthProvider>
  );
}

export default SignUpForm;
