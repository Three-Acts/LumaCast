import { useEffect, useRef, useState } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import {
  formsApiPaths, reconcileConfiguredFields, validateConfiguredSubmission,
  type BookingAvailability, type CustomFormId, type FormDefinition, type FormFieldDefinition, type FormFieldValue
} from "@three-acts/sdk/forms";
import { useConfiguredForm } from "@three-acts/sdk/forms/react";
import { recordFormSubmit } from "../../lib/analytics-events";
import { bookingProblem, bookingRequest, firstChoice, type BookingChoice, type BookingErrors } from "../../lib/booking";
import { apiFetch } from "../../lib/public-api-client";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import formsText from "../../text/forms.json";
import { BookingFields, bookingSummary } from "../bookings/booking-fields";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

const text = formsText.configured;

type Answers = Record<string, FormFieldValue>;

/** `times` is there when the form takes bookings. */
type LoadedForm = { definition: FormDefinition; times?: BookingAvailability };

const readTimes = (id: CustomFormId, signal?: AbortSignal) =>
  apiFetch<BookingAvailability>(formsApiPaths.availability(id), { credentials: "omit", signal });

async function readForm(id: CustomFormId, signal?: AbortSignal): Promise<LoadedForm> {
  const definition = await apiFetch<FormDefinition>(formsApiPaths.definition(id), { credentials: "omit", signal });
  if (definition.id !== id) throw new Error("Unexpected form.");
  return { definition, times: definition.availability && await readTimes(id, signal) };
}

/** Look up the live definition on the visitor's site, independently of the static page build. */
export default function ConfiguredForm({ id }: { id: CustomFormId }) {
  if (import.meta.env?.SITE_READ_ONLY) return <Notice.Root>{text.previewNote}</Notice.Root>;
  return <LoadForm id={id} key={id} />;
}

function LoadForm({ id }: { id: CustomFormId }) {
  const [form, setForm] = useState<LoadedForm>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    readForm(id, controller.signal).then(
      (current) => { if (!controller.signal.aborted) setForm(current); },
      () => { if (!controller.signal.aborted) setFailed(true); }
    );
    return () => controller.abort();
  }, [attempt, id]);

  if (form) return <Questions initial={form.definition} initialTimes={form.times} />;
  if (!failed) return (
    <>
      <p role="status">{text.loading}</p>
      {!import.meta.env?.SITE_READ_ONLY && <noscript>{text.noScript}</noscript>}
    </>
  );
  return (
    <Notice.Root tone="error" title={text.loadError}>
      <Button.Root className="mt-xs" variant="secondary" onClick={() => { setFailed(false); setAttempt(attempt + 1); }}>{common.actions.tryAgain}</Button.Root>
    </Notice.Root>
  );
}

function Questions({ initial, initialTimes }: { initial: FormDefinition; initialTimes?: BookingAvailability }) {
  const [definition, setDefinition] = useState(initial);
  const [times, setTimes] = useState(initialTimes);
  const [choice, setChoice] = useState<BookingChoice | undefined>(() => initialTimes && firstChoice(initialTimes));
  const [taken, setTaken] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [fields, setFields] = useState<Answers>({});
  const [attempted, setAttempted] = useState<{ name: string; email: string; fields: Answers; choice?: BookingChoice }>();
  const [excluded, setExcluded] = useState<string[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const { status, errors, message, definitionChanged, reset, submit } = useConfiguredForm({ definition, apiFetch: sendForm });
  const form = useRef<HTMLFormElement>(null);
  const success = useRef<HTMLDivElement>(null);
  const busy = refreshing || status === "submitting";

  /** Someone else can take a time while this page is open. Show what is left before saying so. */
  async function sendForm<TData>(path: `/${string}`, init?: RequestInit): Promise<TData> {
    try {
      return await apiFetch<TData>(path, init);
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "booking_full") {
        const latest = await readTimes(definition.id).catch(() => undefined);
        if (latest) setTimes(latest);
        setChoice((current) => current && { ...current, ...(latest ?? times)?.availability.type === "multi-day" ? { item: "" } : { start: "" } });
        setTaken(true);
      }
      throw error;
    }
  }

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
      const { definition: next, times: nextTimes } = await readForm(definition.id);
      if (next.revision === definition.revision) {
        setRefreshFailed(true);
        return;
      }
      const reconciled = reconcileConfiguredFields(definition, next, fields);
      const removed = Object.entries(reconciled.removed).flatMap(([key, value]) => {
        if (value === "" || value === false) return [];
        const old = definition.fields.find((field) => field.key === key);
        const option = old?.type === "select" && old.options.find((item) => item.value === value);
        const answer = option ? option.label : typeof value === "boolean" ? (value ? text.yes : text.no) : value;
        return [fill(text.removedAnswer, { question: old?.label ?? key, answer })];
      });
      setExcluded((previous) => [...previous, ...removed]);
      setFields(reconciled.fields);
      setDefinition(next);
      setTimes(nextTimes);
      setChoice((current) => nextTimes && (nextTimes.availability.type === times?.availability.type ? current : firstChoice(nextTimes)));
      setTaken(false);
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
    return (
      <div ref={success} tabIndex={-1}>
        {times && choice
          ? <Notice.Root tone="success" title={formsText.booking.bookedTitle}>{bookingSummary(times, choice)}</Notice.Root>
          : <Notice.Root tone="success">{text.sent}</Notice.Root>}
      </div>
    );
  }

  const request = times && choice && bookingRequest(times, choice);
  const problem = times && request ? bookingProblem(times, request) : {};
  const complete = Object.keys(problem).length === 0;
  const answers = { name, email, fields, website, ...(request && complete ? { booking: request } : {}) };
  const validation = Object.keys(errors).length
    ? validateConfiguredSubmission(definition, { ...answers, form: definition.id, revision: definition.revision })
    : undefined;
  const currentErrors = validation && !validation.ok ? validation.errors : {};
  // A server-only error stays attached until that specific answer changes.
  const errorFor = (key: string, unchanged: boolean) =>
    unchanged ? errors[key] : errors[key] && currentErrors[key];
  /** What to say beside the booking. What the server refused stays until the choice changes. */
  function bookingErrors(): BookingErrors {
    if (taken && message) return { [times?.availability.type === "multi-day" ? "item" : "start"]: message };
    if (!Object.keys(errors).length) return {};
    if (!complete) return problem;
    if (choice !== attempted?.choice) return {};
    return Object.fromEntries((["start", "end", "people", "item", "service"] as const).map((key) => [key, errors[`booking.${key}`]]));
  }
  const formError = (!taken && message) || errors.form || errorFor("fields", fields === attempted?.fields);

  return (
    <form
      data-form={definition.id} aria-label={definition.label} className="flex min-w-0 flex-col gap-lg rounded-card border border-line-strong bg-surface p-lg wrap-anywhere desktop:p-2xl"
      noValidate ref={form} onSubmit={(event) => {
        event.preventDefault();
        if (!busy && !definitionChanged) {
          setAttempted({ ...answers, choice });
          setTaken(false);
          void submit(answers).then((sent) => { if (sent) recordFormSubmit(definition.id, website); });
        }
      }}
    >
      <h2 className="text-body font-medium">{definition.label}</h2>
      {definition !== initial ? (
        <div data-review tabIndex={-1}>
          <Notice.Root title={text.updatedTitle}>
            {text.updated}
            {excluded.length > 0 && (
              <>
                <p className="mt-sm">{text.removedAnswers}</p>
                <ul>{excluded.map((answer, index) => <li className="whitespace-pre-wrap" key={index}>{answer}</li>)}</ul>
              </>
            )}
          </Notice.Root>
        </div>
      ) : null}
      <fieldset className="flex min-w-0 flex-col gap-lg" disabled={busy}>
        {times && choice && (
          <BookingFields times={times} choice={choice} errors={bookingErrors()}
            onChange={(change) => { setChoice({ ...choice, ...change }); setTaken(false); }} />
        )}
        <Field.Root label={common.fields.name} error={errorFor("name", name === attempted?.name)} required={Boolean(times)}>
          <Field.Input autoComplete="name" name="name" required={Boolean(times)} value={name} onChange={(event) => setName(event.target.value)} />
        </Field.Root>
        <Field.Root label={common.fields.email} error={errorFor("email", email === attempted?.email)} required>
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
          <Notice.Root tone="error" title={text.changedTitle}>
            {refreshFailed ? text.refreshError : text.changed}
          </Notice.Root>
          <Button.Root data-refresh loading={refreshing} type="button" onClick={() => void refresh()}>
            {refreshFailed ? common.actions.tryAgain : text.refresh}
          </Button.Root>
        </>
      ) : (
        <>
          {formError ? (
            <div data-error tabIndex={-1}><Notice.Root tone="error">{platformMessage(formError)}</Notice.Root></div>
          ) : null}
          <Button.Root className="w-fit" loading={status === "submitting"} type="submit">{times ? formsText.booking.book : formsText.sendEnquiry}</Button.Root>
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
    return <Field.Checkbox label={required ? fill(text.required, { label: field.label }) : field.label} name={name} required={required}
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
          <option value="">{text.chooseOption}</option>
          {field.options.map(({ label, value }) => <option key={value} value={value}>{label}</option>)}
        </Field.Select>
      ) : field.type === "textarea" ? <Field.Textarea {...props} /> : <Field.Input {...props} type={field.type} />}
    </Field.Root>
  );
}
