import { nextFreeDay } from "../../lib/booking";
import { formatMinutes } from "../../lib/format";
import formsText from "../../text/forms.json";
import { Field } from "../ui/field";
import { DayAndTime, type BookingProps } from "./parts";

const text = formsText.booking;

/** A service, then a day and one of its times. */
export function Appointments(props: BookingProps) {
  const { times, choice, errors, onChange } = props;
  const { availability } = times;
  if (availability.type !== "appointments") return null;
  return (
    <>
      <Field.Root label={text.service} required error={errors.service}>
        <Field.Select name="service" required value={choice.service} onChange={({ target }) => {
          const next = { ...choice, service: target.value };
          onChange({ service: target.value, start: "", date: nextFreeDay(times, next) ?? choice.date });
        }}>
          <option value="">{formsText.configured.chooseOption}</option>
          {availability.services.map(({ id, label, length }) => <option key={id} value={id}>{`${label} (${formatMinutes(length)})`}</option>)}
        </Field.Select>
      </Field.Root>
      {choice.service && <DayAndTime {...props} />}
    </>
  );
}
