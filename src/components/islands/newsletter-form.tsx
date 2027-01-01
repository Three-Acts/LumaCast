import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { validateSubmission } from "@three-acts/sdk/forms";
import { useFormSubmission } from "@three-acts/sdk/forms/react";
import { recordFormSubmit } from "../../lib/analytics-events";
import { apiFetch } from "../../lib/public-api-client";
import { platformMessage } from "../../lib/platform-message";
import { useReadyForm } from "../../lib/use-ready";
import text from "../../text/newsletter.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";
import { StalledHelp } from "../ui/stalled-help";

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
  const preview = import.meta.env?.SITE_READ_ONLY;
  const { form, ready } = useReadyForm((value, checked) => {
    setEmail(value("email"));
    setWebsite(value("website"));
    setConsent(checked("consent"));
  });
  const previewId = useId();
  const previewHint = preview ? previewId : undefined;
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
      recordFormSubmit("newsletter", website);
      setEmail("");
      setConsent(false);
    }
  }

  if (status === "success") {
    return <Notice.Sent>{text.sent}</Notice.Sent>;
  }

  return (
    <form aria-label={text.label} data-form="newsletter" ref={form} method="post" onSubmit={handleSubmit} noValidate className="flex flex-col gap-sm">
      <Field.Root label={<>{text.title}<span className="sr-only"> {text.email}</span></>} error={invalid ? text.emailInvalid : undefined}>
        <Field.Input
          ref={input}
          autoComplete="email"
          readOnly={status === "submitting"}
          name="email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder={text.emailPlaceholder}
        />
      </Field.Root>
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
      <Field.Checkbox
        label={text.consent}
        disabled={status === "submitting"}
        name="consent"
        checked={consent}
        onChange={(event) => setConsent(event.target.checked)}
      />
      {preview && <p id={previewHint} className="text-small text-ink">{text.previewNote}</p>}
      <Button.Root type="submit" variant="primary" loading={status === "submitting"} disabled={preview || !ready}
        aria-describedby={previewHint} className="w-fit">
        {text.submit}
      </Button.Root>
      {!preview && <noscript>{text.noScript}</noscript>}
      {!preview && !ready && <StalledHelp tight>{text.stalled}</StalledHelp>}
      {status === "error" && message && <Notice.Root tone="error">{platformMessage(message)}</Notice.Root>}
      {errors.form && <Notice.Root tone="error">{platformMessage(errors.form)}</Notice.Root>}
    </form>
  );
}

export default NewsletterForm;
