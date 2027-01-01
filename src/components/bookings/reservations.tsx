import { asksPeople, bookingLengths } from "@three-acts/sdk/forms";
import { formatMinutes } from "../../lib/format";
import formsText from "../../text/forms.json";
import { Field } from "../ui/field";
import { DayAndTime, PeopleField, type BookingProps } from "./parts";

const text = formsText.booking;

/** The size of the group, then a day and one of its times. The item and the length are asked where Source offers them. */
export function Reservations(props: BookingProps) {
  const { times, choice, errors, onChange } = props;
  const { availability } = times;
  if (availability.type !== "reservations") return null;
  return (
    <>
      {asksPeople(availability) && <PeopleField {...props} />}
      {availability.chooseItem && (
        <Field.Root label={text.item} required error={errors.item}>
          <Field.Select name="item" required value={choice.item} onChange={({ target }) => onChange({ item: target.value })}>
            <option value="">{formsText.configured.chooseOption}</option>
            {availability.items.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Field.Select>
        </Field.Root>
      )}
      {availability.maxLength > availability.length && (
        <Field.Root label={text.length} required error={errors.end}>
          <Field.Select name="length" value={choice.length} onChange={({ target }) => onChange({ length: Number(target.value) })}>
            {bookingLengths(availability).map((length) => <option key={length} value={length}>{formatMinutes(length)}</option>)}
          </Field.Select>
        </Field.Root>
      )}
      <DayAndTime {...props} />
    </>
  );
}
