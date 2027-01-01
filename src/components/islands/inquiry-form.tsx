import { useId, useRef, useState, type SubmitEvent } from "react";
import { INQUIRY_BRIEF_MAX_BYTES, validateInquiryBrief } from "@three-acts/sdk/forms";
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

type BriefSelection = ReturnType<typeof validateInquiryBrief> | "reading" | null;

/** Read locally. Only Send enquiry transmits the file. */
function readBrief(file: File): Promise<BriefSelection> {
  const { name, size, type } = file;
  if (!size || size > INQUIRY_BRIEF_MAX_BYTES) {
    return Promise.resolve({ ok: false, message: text.inquiry.briefInvalid });
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== "string") {
        reject(reader.error ?? new Error("File reading interrupted."));
        return;
      }
      const data = reader.result.slice(reader.result.indexOf(",") + 1);
      resolve(validateInquiryBrief({ name, size, type: type || "application/pdf", data }));
    };
    reader.readAsDataURL(file);
  });
}

/**
 * `/agencies` page's one island (`form: "inquiry"` — see
 * `@three-acts/sdk/forms`'s `validateSubmission`, which requires
 * `name`/`email`/`message` for this form type and leaves `company`/`phone`/
 * `consent` optional, though every agency lead worth following up on will
 * have a company). The `<form>` itself is the bordered module.
 */
export function InquiryForm({ siteName, allowBrief = false }: { siteName: string; allowBrief?: boolean }) {
  const { status, errors: found, message, submit, reset } = useFormSubmission({ apiFetch });
  const [company, setCompany] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [body, setBody] = useState("");
  const [consent, setConsent] = useState(false);
  const [website, setWebsite] = useState("");
  const [brief, setBrief] = useState<BriefSelection>(null);
  const picker = useRef<HTMLInputElement>(null);
  const sending = status === "submitting";
  const preview = import.meta.env?.SITE_READ_ONLY;
  const { form, ready } = useReadyForm((value, checked) => {
    setCompany(value("company"));
    setName(value("name"));
    setEmail(value("email"));
    setPhone(value("phone"));
    setBody(value("message"));
    setWebsite(value("website"));
    setConsent(checked("consent"));
    // A file chosen early is still in the field, but has not been read.
    const file = picker.current?.files?.[0];
    if (file) void selectBrief(file);
  });
  const { errors, onEdit } = useFieldErrors(form, found);
  const previewHint = useId();

  async function selectBrief(file?: File) {
    if (errors.brief) reset();
    if (!file) {
      setBrief(null);
      return;
    }
    setBrief("reading");
    const selection = await readBrief(file).catch(() => ({
      ok: false as const, message: text.inquiry.briefUnreadable
    }));
    // Replacement and removal both supersede any pending read.
    if (picker.current?.files?.[0] === file) setBrief(selection);
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (preview) return;
    if (brief === "reading" || (brief && !brief.ok)) {
      picker.current?.focus();
      return;
    }
    const ok = await submit({
      form: "inquiry", formRevision: "inquiry-v1", name, email, phone, company, message: body, consent, website,
      ...(brief && { brief: brief.value })
    });
    if (ok) {
      recordFormSubmit("inquiry", website);
      setCompany("");
      setName("");
      setEmail("");
      setPhone("");
      setBody("");
      setConsent(false);
      setBrief(null);
    }
  }

  if (status === "success") {
    return (
      <Notice.Sent title={text.inquiry.sentTitle}>
        {text.inquiry.sent} {site.replies.agency}
      </Notice.Sent>
    );
  }

  return (
    <form
      data-form="inquiry"
      ref={form}
      method="post"
      onSubmit={handleSubmit}
      onChange={onEdit}
      noValidate
      className="flex flex-col gap-lg border border-line-strong rounded-card bg-surface p-xl desktop:p-2xl"
    >
      {preview && <p id={previewHint} className="text-small text-ink">{text.previewNote}</p>}
      <Field.Root label={text.inquiry.company} hint={text.inquiry.companyHint} error={errors.company}>
        <Field.Input
          name="company"
          readOnly={sending}
          autoComplete="organization"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </Field.Root>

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
          placeholder={text.inquiry.messagePlaceholder}
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field.Root>

      {allowBrief && (
        <Field.Root
          label={text.inquiry.brief}
          className="min-w-0"
          hint={preview ? text.inquiry.briefPreviewHint : text.inquiry.briefHint}
          error={brief && brief !== "reading" && !brief.ok ? brief.message : errors.brief}
        >
          <Field.Input
            ref={picker}
            type="file"
            name="brief"
            accept=".pdf,application/pdf"
            disabled={sending}
            className="min-w-0 truncate py-xs file:me-sm file:cursor-pointer file:px-3xs file:border-b file:border-line-strong file:font-medium hover:file:bg-ink hover:file:text-surface"
            onChange={(event) => void selectBrief(event.currentTarget.files?.[0])}
          />
          {brief && (
            <Button.Root
              type="button"
              variant="ghost"
              size="sm"
              disabled={sending}
              className="w-fit self-start"
              onClick={() => {
                if (picker.current) picker.current.value = "";
                void selectBrief();
                picker.current?.focus();
              }}
            >
              {text.inquiry.removeBrief}
            </Button.Root>
          )}
        </Field.Root>
      )}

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
        label={fill(text.inquiry.consent, { siteName })}
        name="consent"
        checked={consent}
        disabled={sending}
        onChange={(event) => setConsent(event.target.checked)}
      />

      <Button.Root type="submit" loading={sending || brief === "reading"} disabled={preview || !ready}
        aria-describedby={preview ? previewHint : undefined} className="w-fit">
        {text.sendEnquiry}
      </Button.Root>

      {!preview && <noscript>{noScriptHelp(site.email)}</noscript>}
      {!preview && !ready && (
        <StalledHelp>{stalledHelp(site.email)}</StalledHelp>
      )}

      {status === "error" && message && <Notice.Root tone="error">{platformMessage(message)}</Notice.Root>}
    </form>
  );
}

export default InquiryForm;
