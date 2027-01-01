import { useMemo } from "react";
import { addDays, asksPeople, localDate } from "@three-acts/sdk/forms";
import { bookingProblem, bookingRequest, itemsBetween, lastDay, openTimes } from "../../lib/booking";
import { formatLocal, localTime } from "../../lib/format";
import { platformMessage } from "../../lib/platform-message";
import formsText from "../../text/forms.json";
import { Field } from "../ui/field";
import { Choices, PeopleField, roomLeft, type BookingProps } from "./parts";

const text = formsText.booking;

/** The dates first, then what is free between them. */
export function MultiDay(props: BookingProps) {
  const { times, choice, errors, onChange } = props;
  const { availability, now } = times;
  const items = useMemo(() => itemsBetween(times, choice), [times, choice]);
  if (availability.type !== "multi-day") return null;
  const timed = Boolean(availability.times);
  const [from, to] = [choice.start.slice(0, 10), choice.end.slice(0, 10)];
  /** Keeps the time while it is still open on the new date. */
  const at = (date: string, before: string) => {
    if (!timed || !date) return date;
    const open = openTimes(availability, date);
    return `${date}T${open.includes(before.slice(11)) ? before.slice(11) : open[0] ?? "00:00"}`;
  };
  const dates = Boolean(from && to);
  // Without anything to offer, the rules say why.
  const { start, end, people } = dates && !items.length ? bookingProblem(times, bookingRequest(times, choice)) : {};
  const full = items.length > 0 && items.every(({ free }) => !free);
  const refused = start ?? end ?? people;

  const day = (label: string, timeLabel: string, name: "start" | "end", value: string, min: string, change: (next: string) => void) => (
    <div className="flex min-w-0 flex-col gap-md">
      <Field.Root label={label} required error={errors[name]}>
        <Field.Input name={name} type="date" min={min} required value={value.slice(0, 10)} max={name === "start" ? lastDay(times) : undefined}
          onChange={({ target }) => change(at(target.value, value))} />
      </Field.Root>
      {timed && value && (
        <Field.Root label={timeLabel} required>
          <Field.Select name={`${name}-time`} value={value.slice(11)} onChange={({ target }) => change(`${value.slice(0, 10)}T${target.value}`)}>
            {!openTimes(availability, value.slice(0, 10)).length && <option value={value.slice(11)}>{text.noTimes}</option>}
            {openTimes(availability, value.slice(0, 10)).map((time) => <option key={time} value={time}>{formatLocal(`${now.slice(0, 10)}T${time}`, localTime)}</option>)}
          </Field.Select>
        </Field.Root>
      )}
    </div>
  );

  return (
    <>
      {asksPeople(availability) && <PeopleField {...props} />}
      <div className="grid gap-lg min-portrait:grid-cols-2">
        {day(text.from, text.fromTime, "start", choice.start, localDate(now), (start) => {
          const soonest = start && addDays(start, availability.minimum) + start.slice(10);
          onChange({ start, ...(start && choice.end < soonest ? { end: at(soonest.slice(0, 10), start) } : {}) });
        })}
        {day(text.to, text.toTime, "end", choice.end, addDays(from || now, availability.minimum), (end) => onChange({ end }))}
      </div>
      {(dates || errors.item) && (
        <Choices
          name="item" label={text.available} error={full && errors.item ? text.datesFull : errors.item} value={choice.item} onChange={(item) => onChange({ item })}
          options={items.map(({ free, id, label, left }) => ({ value: id, label, note: roomLeft(left), free }))}
        >
          {(full ? !errors.item : !items.length) && !errors.start && !errors.end && <p role="status">{refused ? platformMessage(refused) : full ? text.datesFull : text.noneFree}</p>}
        </Choices>
      )}
    </>
  );
}
