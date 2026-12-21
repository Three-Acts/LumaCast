import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { validateSubmission } from "@three-acts/sdk/forms";
import { useFormSubmission } from "@three-acts/sdk/forms/react";
import { recordFormConversion } from "../../lib/analytics-events";
import { apiFetch } from "../../lib/public-api-client";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/**
 * Footer newsletter signup — `form: "newsletter"` needs no `name`/`message`
 * (see `@three-acts/sdk/forms`'s `validateSubmission`), just an email and a
 * consent checkbox.
 */
export function NewsletterForm() {
  const { status, errors, message, submit } = useFormSubmission({ apiFetch });
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const emailId = useId();
  const preview = import.meta.env?.SITE_READ_ONLY;
  const previewHint = preview ? `${emailId}-preview` : undefined;
  const input = useRef<HTMLInputElement>(null);
  const [submittedEmail, setSubmittedEmail] = useState("");
  const invalid = errors.email && (email === submittedEmail || !validateSubmission({ form: "newsletter", email }).ok);

  useEffect(() => {
    if (errors.email) input.current?.focus();
  }, [errors]);

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    setSubmittedEmail(email);
    const ok = await submit({ form: "newsletter", formRevision: "newsletter-v1", email, consent, website });
    if (ok) {
      recordFormConversion("newsletter_signup_requested", website);
      setEmail("");
      setConsent(false);
    }
  }

  if (status === "success") {
    return <Notice.Root tone="success">We received your signup request.</Notice.Root>;
  }

  return (
    <form aria-label="Newsletter signup" onSubmit={handleSubmit} noValidate className="flex flex-col gap-sm">
      <p className="text-body font-medium text-ink">Newsletter</p>
      {preview && <p id={previewHint} className="text-small text-ink">Signup is disabled in this read-only preview.</p>}
      <div className="flex flex-col gap-sm min-portrait:flex-row">
        <label className="sr-only" htmlFor={emailId}>
          Email address
        </label>
        <input
          id={emailId}
          ref={input}
          autoComplete="email"
          readOnly={status === "submitting"}
          name="email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="you@example.com"
          aria-invalid={invalid || undefined}
          aria-describedby={invalid ? `${emailId}-error` : undefined}
          className="focus-ring min-h-control min-w-0 flex-1 rounded-control border border-line-strong bg-surface px-sm text-body text-ink"
        />
        {/* Honeypot: real visitors never see or fill this in. A bot that fills every input tips itself off to the API. */}
        <input
          type="text"
          name="website"
          value={website}
          onChange={(event) => setWebsite(event.target.value)}
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="sr-only"
        />
        <Button.Root type="submit" variant="primary" loading={status === "submitting"} disabled={preview}
          aria-describedby={previewHint} className="w-fit disabled:hover:bg-ink disabled:hover:text-surface">
          Request signup
        </Button.Root>
      </div>
      <Field.Checkbox
        label="Also send me occasional product updates and release news (optional)."
        disabled={status === "submitting"}
        checked={consent}
        onChange={(event) => setConsent(event.target.checked)}
      />
      {invalid && (
        <p id={`${emailId}-error`} role="alert" className="text-small text-ink">
          Enter a valid email address.
        </p>
      )}
      {status === "error" && message && <Notice.Root tone="error">{message}</Notice.Root>}
      {errors.form && <Notice.Root tone="error">{errors.form}</Notice.Root>}
    </form>
  );
}

export default NewsletterForm;
