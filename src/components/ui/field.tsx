/* eslint-disable react-refresh/only-export-components */
import { createContext, forwardRef, useContext, useId } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/class-names";
import { platformMessage } from "../../lib/platform-message";
import common from "../../text/common.json";

type FieldContextValue = {
  id: string;
  describedBy?: string;
  invalid: boolean;
};

const FieldContext = createContext<FieldContextValue | null>(null);

const CONTROL_BASE =
  "focus-ring block min-h-control w-full rounded-control border border-line-strong bg-surface px-sm text-body text-ink transition-colors aria-invalid:frame disabled:cursor-not-allowed disabled:opacity-disabled";

/** Reads the enclosing Field.Root's id/aria wiring; every Field.* control uses this so it "just works" nested in Root without repeating props. */
function useFieldContext() {
  return useContext(FieldContext);
}

type FieldRootProps = {
  /** Stable id for the control; generated when omitted. */
  id?: string;
  label: ReactNode;
  error?: ReactNode;
  /** A focused form summary can provide the only announcement. */
  announceError?: boolean;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Composes a label, a single form control, an optional hint and an error
 * message with the id/`aria-describedby`/`aria-invalid` wiring done for you.
 * Wrap one Field.Input/Textarea/Select per Root. Field.Checkbox is
 * self-contained (its label sits beside the box) and is used standalone,
 * without Root.
 */
function Root({ id: idProp, label, error, announceError = true, hint, required, className, children }: FieldRootProps) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = errorId ?? hintId;

  return (
    <FieldContext.Provider value={{ id, describedBy, invalid: Boolean(error) }}>
      <div className={cn("flex flex-col gap-xs", className)}>
        <label htmlFor={id} className="text-body font-medium text-ink">
          {label}
          {required && (
            <span aria-hidden="true" className="ms-3xs">
              *
            </span>
          )}
        </label>
        {children}
        {hint && !error && (
          <p id={hintId} className="text-small text-ink">
            {hint}
          </p>
        )}
        {error && (
          <p id={errorId} role={announceError ? "alert" : undefined} className="text-small font-medium text-ink">
            {common.error} {typeof error === "string" ? platformMessage(error) : error}
          </p>
        )}
      </div>
    </FieldContext.Provider>
  );
}

type InputProps = InputHTMLAttributes<HTMLInputElement>;

/** A single-line text control. Works controlled (`value`/`onChange`) or uncontrolled (`defaultValue`). */
const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ id, className, ...props }, ref) {
  const field = useFieldContext();
  return (
    <input
      ref={ref}
      id={id ?? field?.id}
      aria-invalid={field?.invalid || undefined}
      aria-describedby={field?.describedBy}
      className={cn(CONTROL_BASE, className)}
      {...props}
    />
  );
});

type TextareaProps = TextareaHTMLAttributes<HTMLTextAreaElement>;

/** A multi-line text control (messages, addresses, descriptions). */
const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(function Textarea({ id, className, rows = 4, ...props }, ref) {
  const field = useFieldContext();
  return (
    <textarea
      ref={ref}
      id={id ?? field?.id}
      rows={rows}
      aria-invalid={field?.invalid || undefined}
      aria-describedby={field?.describedBy}
      className={cn(CONTROL_BASE, "resize-y py-xs", className)}
      {...props}
    />
  );
});

type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

/** A native `<select>` control — grind, size, country, sort order. */
const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ id, className, children, ...props }, ref) {
  const field = useFieldContext();
  return (
    <select
      ref={ref}
      id={id ?? field?.id}
      aria-invalid={field?.invalid || undefined}
      aria-describedby={field?.describedBy}
      className={cn(CONTROL_BASE, "pe-2xl", className)}
      {...props}
    >
      {children}
    </select>
  );
});

type CheckboxProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & {
  label: ReactNode;
  error?: ReactNode;
  hint?: ReactNode;
  className?: string;
};

/**
 * A standalone checkbox with its label beside the box (consent, marketing
 * opt-in, "remember me"). Not nested in Field.Root — it manages its own id
 * and `aria-describedby` the same way Root does.
 */
const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox(
  { id: idProp, label, error, hint, className, ...props },
  ref
) {
  const generatedId = useId();
  const id = idProp ?? generatedId;
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-xs", className)}>
      <label htmlFor={id} className="flex cursor-pointer items-start gap-xs text-body text-ink">
        <input
          ref={ref}
          id={id}
          type="checkbox"
          aria-invalid={Boolean(error) || undefined}
          aria-describedby={describedBy}
          className="focus-ring mt-3xs size-md shrink-0 appearance-none rounded-control border border-line-strong bg-surface checked:bg-ink checked:bg-tick aria-invalid:frame disabled:opacity-disabled forced-colors:appearance-auto"
          {...props}
        />
        <span>{label}</span>
      </label>
      {hint && !error && (
        <p id={hintId} className="ps-xl text-small text-ink">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} role="alert" className="ps-xl text-small font-medium text-ink">
          {common.error} {typeof error === "string" ? platformMessage(error) : error}
        </p>
      )}
    </div>
  );
});

export const Field = {
  Checkbox,
  Input,
  Root,
  Select,
  Textarea
};

export type { CheckboxProps, FieldRootProps, InputProps, SelectProps, TextareaProps };
