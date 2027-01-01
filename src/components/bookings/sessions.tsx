import { useMemo, useState } from "react";
import { sessionsFor } from "../../lib/booking";
import { formatLocal, localDay, localTime } from "../../lib/format";
import formsText from "../../text/forms.json";
import { Button } from "../ui/button";
import { Choices, PeopleField, roomLeft, type BookingProps } from "./parts";

const text = formsText.booking;
const FIRST_SESSIONS = 6;

/** The size of the group, then the next sessions and what is left in each. */
export function Sessions(props: BookingProps) {
  const { times, choice, errors, onChange } = props;
  const [all, setAll] = useState(false);
  const sessions = useMemo(() => sessionsFor(times, choice), [times, choice]);
  const shown = all ? sessions : sessions.slice(0, FIRST_SESSIONS);
  return (
    <>
    <PeopleField {...props} />
    <Choices
      name="session" label={text.session} error={errors.start} value={choice.start} onChange={(start) => onChange({ start })}
      options={shown.map(({ end, free, left, start }) => ({
        value: start, label: formatLocal(start, { ...localDay, ...localTime }, end), note: roomLeft(left), free
      }))}
    >
      {!sessions.length && <p role="status">{text.noSessions}</p>}
      {shown.length < sessions.length && (
        <Button.Root className="w-fit" type="button" variant="secondary" size="sm" onClick={() => setAll(true)}>{text.more}</Button.Root>
      )}
    </Choices>
    </>
  );
}
