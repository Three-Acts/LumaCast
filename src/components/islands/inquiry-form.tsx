import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { INQUIRY_BRIEF_MAX_BYTES, validateInquiryBrief } from "@three-acts/sdk/forms";
import { useFormSubmission } from "@three-acts/sdk/forms/react";
import { recordFormConversion } from "../../lib/analytics-events";
import { apiFetch } from "../../lib/public-api-client";
import { site } from "../../site";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

type BriefSelection = ReturnType<typeof validateInquiryBrief> | "reading" | null;

/** Read locally. Only Send enquiry transmits the file. */
function readBrief(file: File): Promise<BriefSelection> {
  const { name, size, type } = file;
  if (!size || size > INQUIRY_BRIEF_MAX_BYTES) {
    return Promise.resolve({ ok: false, message: "Choose a non-empty PDF up to 512 KiB." });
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
export function InquiryForm({ allowBrief = false }: { allowBrief?: boolean }) {
  const { status, errors, message, submit, reset } = useFormSubmission({ apiFetch });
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
  const previewHint = useId();

  useEffect(() => {
    if (errors.brief) picker.current?.focus();
  }, [errors.brief]);

  async function selectBrief(file?: File) {
    if (errors.brief) reset();
    if (!file) {
      setBrief(null);
      return;
    }
    setBrief("reading");
    const selection = await readBrief(file).catch(() => ({
      ok: false as const, message: "Couldn’t read this file. Remove it and choose it again."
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
      recordFormConversion("enquiry_submitted", website);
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
      <Notice.Root tone="success" title="Enquiry sent">
        Thanks for telling us about your studio. {site.replies.agency}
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
      <Field.Root label="Company" hint="Your agency or studio name" error={errors.company}>
        <Field.Input
          name="company"
          disabled={sending}
          autoComplete="organization"
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </Field.Root>

      <Field.Root label="Name" error={errors.name} required>
        <Field.Input
          name="name"
          disabled={sending}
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
          disabled={sending}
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
          disabled={sending}
          autoComplete="tel"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
      </Field.Root>

      <Field.Root label="Message" error={errors.message} required>
        <Field.Textarea
          name="message"
          disabled={sending}
          rows={5}
          required
          placeholder="Roughly how many client sites a year, and what you're building today — the more detail, the faster we can reply."
          value={body}
          onChange={(event) => setBody(event.target.value)}
        />
      </Field.Root>

      {allowBrief && (
        <Field.Root
          label="Project brief"
          className="min-w-0"
          hint={preview
            ? "Optional PDF up to 512 KiB. The file stays on this device in preview."
            : "Optional PDF up to 512 KiB. Only our enquiry team can download it. We keep it until we delete your enquiry."}
          error={brief && brief !== "reading" && !brief.ok ? brief.message : errors.brief}
        >
          <Field.Input
            ref={picker}
            type="file"
            name="brief"
            accept=".pdf,application/pdf"
            disabled={sending}
            className="min-w-0 truncate py-xs file:mr-sm file:cursor-pointer file:font-medium file:underline"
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
              Remove file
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
        label={`I consent to ${site.name} storing these details to respond to this enquiry.`}
        checked={consent}
        disabled={sending}
        onChange={(event) => setConsent(event.target.checked)}
      />

      <Button.Root type="submit" loading={sending || brief === "reading"} disabled={preview}
        aria-describedby={preview ? previewHint : undefined} className="w-fit disabled:hover:bg-ink disabled:hover:text-surface">
        Send enquiry
      </Button.Root>

      {status === "error" && message && <Notice.Root tone="error">{message}</Notice.Root>}
    </form>
  );
}

export default InquiryForm;
