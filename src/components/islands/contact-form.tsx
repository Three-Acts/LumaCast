import { useId, useState, type SubmitEvent } from "react";
import { useFormSubmission } from "@three-acts/sdk/forms/react";
import { recordFormSubmit } from "../../lib/analytics-events";
import { apiFetch } from "../../lib/public-api-client";
import { site } from "../../site";
import { useFieldErrors, useReadyForm } from "../../lib/use-ready";
import { noScriptHelp, stalledHelp } from "../../lib/form-help";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/forms.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";
import { StalledHelp } from "../ui/stalled-help";

/**
 * `/contact` page's one island (`form: "contact"` — see `@three-acts/sdk/forms`'s
 * `validateSubmission`, which requires `name`/`email`/`message` for this
 * form type and leaves `phone`/`consent` optional). The `<form>` itself is
 * the bordered module — a 1px black border on white, matching every other
 * card/tile in the system.
 */
export function ContactForm({ siteName }: { siteName: string }) {
  const { status, errors: found, message, submit } = useFormSubmission({ apiFetch });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const sending = status === "submitting";
  const preview = import.meta.env?.SITE_READ_ONLY;
  const { form, ready } = useReadyForm((value, checked) => {
    setName(value("name"));
    setEmail(value("email"));
    setPhone(value("phone"));
    setBody(value("message"));
    setWebsite(value("website"));
    setConsent(checked("consent"));
  });
  const { errors, onEdit } = useFieldErrors(form, found);
  const previewHint = useId();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    const ok = await submit({ form: "contact", formRevision: "contact-v1", name, email, phone, message: body, consent, website });
    if (ok) {
      recordFormSubmit("contact", website);
      setName("");
      setEmail("");
      setPhone("");
      setBody("");
      setConsent(false);
    }
  }

  if (status === "success") {
    return (
      <Notice.Sent title={text.contact.sentTitle}>
        {text.contact.sent} {site.replies.contact}
      </Notice.Sent>
    );
  }

  return (
    <form
      data-form="contact"
      ref={form}
      method="post"
      onSubmit={handleSubmit}
      onChange={onEdit}
      noValidate
      className="flex flex-col gap-lg border border-line-strong rounded-card bg-surface p-xl desktop:p-2xl"
    >
      {preview && <p id={previewHint} className="text-small text-ink">{text.previewNote}</p>}
      <Field.Root label={common.fields.name} error={errors.name} required>
        <Field.Input
          name="name"
          readOnly={sending}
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
          readOnly={sending}
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </Field.Root>

      <Field.Root label={common.fields.phone} hint={common.fields.optional} error={errors.phone}>
        <Field.Input
          type="tel"
          name="phone"
          readOnly={sending}
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field.Root>

      <Field.Root label={common.fields.message} error={errors.message} required>
        <Field.Textarea
          name="message"
          readOnly={sending}
          rows={5}
          required
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field.Root>

      {/* Honeypot: real visitors never see or fill this in. A bot that fills every input tips itself off to the API. */}
      <input
        type="text"
        name="website"
        readOnly={sending}
        value={website}
        onChange={(event) => setWebsite(event.target.value)}
        tabIndex={-1}
        autoComplete="off"
        aria-hidden="true"
        className="sr-only"
      />

      <Field.Checkbox
        label={fill(text.contact.consent, { siteName })}
        disabled={sending}
        name="consent"
        checked={consent}
        onChange={(event) => setConsent(event.target.checked)}
      />

      <Button.Root type="submit" loading={sending} disabled={preview || !ready} aria-describedby={preview ? previewHint : undefined}
        className="w-fit">
        {text.contact.send}
      </Button.Root>

      {!preview && <noscript>{noScriptHelp(site.email)}</noscript>}
      {!preview && !ready && (
        <StalledHelp>{stalledHelp(site.email)}</StalledHelp>
      )}

      {status === "error" && message && <Notice.Root tone="error">{platformMessage(message)}</Notice.Root>}
    </form>
  );
}

export default ContactForm;
