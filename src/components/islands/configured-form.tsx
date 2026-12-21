import { useEffect, useRef, useState } from "react";
import {
  formsApiPaths, reconcileConfiguredFields, validateConfiguredSubmission,
  type CustomFormId, type FormDefinition, type FormFieldDefinition, type FormFieldValue
} from "@three-acts/sdk/forms";
import { useConfiguredForm } from "@three-acts/sdk/forms/react";
import { apiFetch } from "../../lib/public-api-client";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

type Answers = Record<string, FormFieldValue>;

async function readForm(id: CustomFormId, signal?: AbortSignal) {
  const definition = await apiFetch<FormDefinition>(formsApiPaths.definition(id), { credentials: "omit", signal });
  if (definition.id !== id) throw new Error("Unexpected form.");
  return definition;
}

/** Look up the live definition on the visitor's site, independently of the static page build. */
export default function ConfiguredForm({ id }: { id: CustomFormId }) {
  if (import.meta.env?.SITE_READ_ONLY) return <Notice.Root>This form is unavailable in a read-only preview.</Notice.Root>;
  return <LoadForm id={id} key={id} />;
}

function LoadForm({ id }: { id: CustomFormId }) {
  const [definition, setDefinition] = useState<FormDefinition>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    readForm(id, controller.signal).then(
      (current) => { if (!controller.signal.aborted) setDefinition(current); },
      () => { if (!controller.signal.aborted) setFailed(true); }
    );
    return () => controller.abort();
  }, [attempt, id]);

  if (definition) return <Questions initial={definition} />;
  if (!failed) return <p role="status">Loading form…</p>;
  return (
    <Notice.Root tone="error" title="Couldn’t load this form">
      <Button.Root className="mt-xs" variant="secondary" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>Try again</Button.Root>
    </Notice.Root>
  );
}

function Questions({ initial }: { initial: FormDefinition }) {
  const [definition, setDefinition] = useState(initial);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [fields, setFields] = useState<Answers>({});
  const [attempted, setAttempted] = useState<{ name: string; email: string; fields: Answers }>();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const { status, errors, message, definitionChanged, reset, submit } = useConfiguredForm({ definition, apiFetch });
  const form = useRef<HTMLFormElement>(null);
  const success = useRef<HTMLDivElement>(null);
  const busy = refreshing || status === "submitting";

  useEffect(() => {
    if (status === "success") success.current?.focus();
    if (status === "error") {
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-refresh], [data-error]')?.focus();
    }
  }, [status, errors]);

  async function refresh() {
    setRefreshing(true);
    setRefreshFailed(false);
    try {
      const next = await readForm(definition.id);
      if (next.revision === definition.revision) {
        setRefreshFailed(true);
        return;
      }
      const reconciled = reconcileConfiguredFields(definition, next, fields);
      const removed = Object.entries(reconciled.removed).flatMap(([key, value]) => {
        if (value === "" || value === false) return [];
        const old = definition.fields.find((field) => field.key === key);
        const option = old?.type === "select" && old.options.find((item) => item.value === value);
        const text = option ? option.label : typeof value === "boolean" ? (value ? "Yes" : "No") : value;
        return [(old?.label ?? key) + " — " + text];
      });
      setExcluded((previous) => [...previous, ...removed]);
      setFields(reconciled.fields);
      setDefinition(next);
      reset();
      requestAnimationFrame(() => {
        const target = next.fields.find((field) => field.required && !reconciled.fields[field.key]);
        const control = target && form.current?.elements.namedItem("fields." + target.key);
        if (control instanceof HTMLElement) control.focus();
        else form.current?.querySelector<HTMLElement>("[data-review]")?.focus();
      });
    } catch {
      setRefreshFailed(true);
    } finally {
      setRefreshing(false);
    }
  }

  if (status === "success") {
    return <div ref={success} tabIndex={-1}><Notice.Root tone="success">Thanks. We received your enquiry.</Notice.Root></div>;
  }

  const answers = { name, email, fields, website };
  const validation = Object.keys(errors).length
    ? validateConfiguredSubmission(definition, { ...answers, form: definition.id, revision: definition.revision })
    : undefined;
  const currentErrors = validation && !validation.ok ? validation.errors : {};
  // A server-only error stays attached until that specific answer changes.
  const errorFor = (key: string, unchanged: boolean) =>
    unchanged ? errors[key] : errors[key] && currentErrors[key];
  const formError = message || errors.form || errorFor("fields", fields === attempted?.fields);

  return (
    <form
      aria-label={definition.label} className="flex min-w-0 flex-col gap-lg rounded-card border border-line-strong bg-surface p-lg wrap-anywhere desktop:p-2xl"
      noValidate ref={form} onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !definitionChanged) {
          setAttempted(answers);
          void submit(answers);
        }
      }}
    >
      <h2 className="text-body font-medium">{definition.label}</h2>
      {definition !== initial ? (
        <div data-review tabIndex={-1}>
          <Notice.Root title="Review the updated form">
            We kept your matching answers. Check the questions before sending.
            {excluded.length > 0 && (
              <>
                <p className="mt-sm">These answers no longer fit the form. Copy anything you need. They won’t be sent.</p>
                <ul>{excluded.map((answer, index) => <li className="whitespace-pre-wrap" key={index}>{answer}</li>)}</ul>
              </>
            )}
          </Notice.Root>
        </div>
      ) : null}
      <fieldset className="flex min-w-0 flex-col gap-lg" disabled={busy}>
        <Field.Root label="Name" error={errorFor("name", name === attempted?.name)}>
          <Field.Input autoComplete="name" name="name" value={name} onChange={(event) => setName(event.target.value)} />
        </Field.Root>
        <Field.Root label="Email" error={errorFor("email", email === attempted?.email)} required>
          <Field.Input autoComplete="email" name="email" required type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
        </Field.Root>
        {definition.fields.map((field) => (
          <Question
            key={field.key} field={field} value={fields[field.key]}
            error={errorFor("fields." + field.key, fields[field.key] === attempted?.fields[field.key])}
            onChange={(value) => setFields({ ...fields, [field.key]: value })}
          />
        ))}
        <input aria-hidden="true" autoComplete="off" className="sr-only" name="website" tabIndex={-1} type="text"
          value={website} onChange={(event) => setWebsite(event.target.value)} />
      </fieldset>
      {definitionChanged ? (
        <>
          <Notice.Root tone="error" title="This form has changed">
            {refreshFailed ? "Couldn’t load the latest questions. Your answers are still here." : "Load the latest questions to review your answers before sending."}
          </Notice.Root>
          <Button.Root data-refresh loading={refreshing} type="button" onClick={() => void refresh()}>
            {refreshFailed ? "Try again" : "Review updated form"}
          </Button.Root>
        </>
      ) : (
        <>
          {formError ? (
            <div data-error tabIndex={-1}><Notice.Root tone="error">{formError}</Notice.Root></div>
          ) : null}
          <Button.Root className="w-fit" loading={status === "submitting"} type="submit">Send enquiry</Button.Root>
        </>
      )}
    </form>
  );
}

function Question({ field, value, error, onChange }: {
  field: FormFieldDefinition; value?: FormFieldValue; error?: string; onChange: (value: FormFieldValue) => void;
}) {
  const name = "fields." + field.key;
  const required = field.required;
  if (field.type === "boolean") {
    return <Field.Checkbox label={field.label + (required ? " (required)" : "")} name={name} required={required}
      checked={value === true} onChange={(event) => onChange(event.target.checked)} error={error} />;
  }
  const props = {
    name, required, value: typeof value === "string" ? value : "",
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => onChange(event.target.value)
  };
  return (
    <Field.Root label={field.label} required={required} error={error}>
      {field.type === "select" ? (
        <Field.Select {...props}>
          <option value="">Choose an option</option>
          {field.options.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
        </Field.Select>
      ) : field.type === "textarea" ? <Field.Textarea {...props} /> : <Field.Input {...props} type={field.type} />}
    </Field.Root>
  );
}
