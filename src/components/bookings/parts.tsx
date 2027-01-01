/* eslint-disable react-refresh/only-export-components */
import { useId, useMemo, type ReactNode } from "react";
import { localDate, type BookingAvailability } from "@three-acts/sdk/forms";
import { groupTooLarge, lastDay, mostPeople, nextFreeDay, timesOn, type BookingChoice, type BookingErrors } from "../../lib/booking";
import { cn } from "../../lib/class-names";
import { formatCount, formatLocal, localDay, localTime } from "../../lib/format";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import formsText from "../../text/forms.json";
import { Button } from "../ui/button";
import { Field } from "../ui/field";

const text = formsText.booking;

/** What each type of booking is given: what is free, what the visitor chose and what is wrong with it. */
export type BookingProps = {
  times: BookingAvailability;
  choice: BookingChoice;
  errors: BookingErrors;
  onChange: (change: Partial<BookingChoice>) => void;
};

export const roomLeft = (left: number) => left ? formatCount(text.left, left) : text.full;

/** How many people are coming. */
export function PeopleField({ times, choice, errors, onChange }: BookingProps) {
  return (
    <Field.Root label={text.people} required error={errors.people}>
      <Field.Input name="people" type="number" inputMode="numeric" min={1} max={mostPeople(times.availability)} required
        value={choice.people} onChange={({ target }) => onChange({ people: target.value })} />
    </Field.Root>
  );
}

/** One day and its times. */
export function DayAndTime({ times, choice, errors, onChange }: BookingProps) {
  const shown = useMemo(() => timesOn(times, choice), [times, choice]);
  const free = shown.some((time) => time.free);
  const tooLarge = groupTooLarge(times.availability, choice);
  const nextDay = useMemo(() => free || tooLarge ? undefined : nextFreeDay(times, choice), [free, tooLarge, times, choice]);
  return (
    <>
      <Field.Root label={text.day} required>
        <Field.Input name="date" type="date" min={localDate(times.now)} max={lastDay(times)} required
          value={choice.date} onChange={({ target }) => onChange({ date: target.value, start: "" })} />
      </Field.Root>
      <Choices
        name="time" label={text.time} compact error={errors.start} value={choice.start} onChange={(start) => onChange({ start })}
        options={shown.map(({ free, start }) => ({ value: start, label: formatLocal(start, localTime), free }))}
      >
        {!free && (
          <div className="flex flex-col items-start gap-sm">
            <p role="status">{tooLarge ? text.tooLarge : nextDay || !choice.date ? text.noTimes : text.noneFree}</p>
            {nextDay && (
              <Button.Root type="button" variant="secondary" size="sm" onClick={() => onChange({ date: nextDay, start: "" })}>
                {fill(text.nextDay, { day: formatLocal(nextDay, localDay) })}
              </Button.Root>
            )}
          </div>
        )}
      </Choices>
    </>
  );
}

type ChoicesProps = {
  name: string;
  label: string;
  /** Short options side by side, such as times. */
  compact?: boolean;
  error?: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string; note?: string; free: boolean }[];
  /** What to say, or offer, below the options. */
  children?: ReactNode;
};

/** One choice out of several. What is taken stays in view and can't be chosen. */
export function Choices({ name, label, compact, error, value, onChange, options, children }: ChoicesProps) {
  const id = useId();
  return (
    <fieldset role="radiogroup" tabIndex={-1} aria-required="true" aria-invalid={Boolean(error) || undefined} aria-describedby={error ? `${id}-error` : undefined}
      className="focus-ring flex min-w-0 flex-col gap-sm">
      <legend className="mb-xs text-body font-medium text-ink">{label}<span aria-hidden="true" className="ms-3xs">*</span></legend>
      {options.length > 0 && (
        <div className={compact ? "grid grid-cols-2 gap-xs min-portrait:grid-cols-3" : "grid gap-xs"}>
          {options.map((option) => (
            <label key={option.value} className={cn(
              "flex min-h-control items-center gap-xs rounded-control border border-line-strong px-sm py-xs text-body text-ink has-checked:frame",
              option.free ? "cursor-pointer" : "cursor-not-allowed opacity-disabled"
            )}>
              <input type="radio" name={name} value={option.value} disabled={!option.free} checked={option.free && option.value === value}
                onChange={() => onChange(option.value)} className="focus-ring size-md shrink-0 accent-ink" />
              <span className={cn("min-w-0 flex-1", !option.free && compact && "line-through")}>{option.label}</span>
              {option.note && <span className="shrink-0 text-small">{option.note}</span>}
            </label>
          ))}
        </div>
      )}
      {children}
      {error && <p id={`${id}-error`} role="alert" className="text-small font-medium text-ink">{common.error} {platformMessage(error)}</p>}
    </fieldset>
  );
}
