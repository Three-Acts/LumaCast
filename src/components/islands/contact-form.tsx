import { useId, useState, type SubmitEvent } from "react";
import { useFormSubmission } from "@three-acts/sdk/forms/react";
import { recordFormConversion } from "../../lib/analytics-events";
import { apiFetch } from "../../lib/public-api-client";
import { site } from "../../site";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

/**
 * `/contact` page's one island (`form: "contact"` — see `@three-acts/sdk/forms`'s
 * `validateSubmission`, which requires `name`/`email`/`message` for this
 * form type and leaves `phone`/`consent` optional). The `<form>` itself is
 * the bordered module — a 1px black border on white, matching every other
 * card/tile in the system.
 */
export function ContactForm() {
  const { status, errors, message, submit } = useFormSubmission({ apiFetch });
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const sending = status === "submitting";
  const preview = import.meta.env?.SITE_READ_ONLY;
  const previewHint = useId();

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    const ok = await submit({ form: "contact", formRevision: "contact-v1", name, email, phone, message: body, consent, website });
    if (ok) {
      recordFormConversion("contact_submitted", website);
      setName("");
      setEmail("");
      setPhone("");
      setBody("");
      setConsent(false);
    }
  }

  if (status === "success") {
    return (
      <Notice.Root tone="success" title="Message sent">
        Thanks for getting in touch. {site.replies.contact}
      </Notice.Root>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-lg border border-line-strong rounded-card bg-surface p-xl desktop:p-2xl"
    >
      {preview && <p id={previewHint} className="text-small text-ink">Sending is disabled in this read-only preview.</p>}
      <Field.Root label="Name" error={errors.name} required>
        <Field.Input
          name="name"
          readOnly={sending}
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </Field.Root>

      <Field.Root label="Email" error={errors.email} required>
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

      <Field.Root label="Phone" hint="Optional" error={errors.phone}>
        <Field.Input
          type="tel"
          name="phone"
          readOnly={sending}
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field.Root>

      <Field.Root label="Message" error={errors.message} required>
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
        label={`I consent to ${site.name} storing these details to respond to my enquiry.`}
        disabled={sending}
        checked={consent}
        onChange={(event) => setConsent(event.target.checked)}
      />

      <Button.Root type="submit" loading={sending} disabled={preview} aria-describedby={preview ? previewHint : undefined}
        className="w-fit disabled:hover:bg-ink disabled:hover:text-surface">
        Send message
      </Button.Root>

      {status === "error" && message && <Notice.Root tone="error">{message}</Notice.Root>}
    </form>
  );
}

export default ContactForm;
