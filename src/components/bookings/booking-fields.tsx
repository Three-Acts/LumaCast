/* eslint-disable react-refresh/only-export-components */
import { localNow, type BookingAvailability } from "@three-acts/sdk/forms";
import type { BookingChoice } from "../../lib/booking";
import { formatLocal, localDay, localTime, siteLocale } from "../../lib/format";
import { fill } from "../../lib/text";
import formsText from "../../text/forms.json";
import { Appointments } from "./appointments";
import { MultiDay } from "./multi-day";
import type { BookingProps } from "./parts";
import { Reservations } from "./reservations";
import { Sessions } from "./sessions";

/** A website with one type of booking can keep that one and delete the other files. */
const byType = { appointments: Appointments, reservations: Reservations, sessions: Sessions, "multi-day": MultiDay };

/** "Wed, December 30, 6:00 PM", or both ends of a booking over several days. */
export function bookingSummary({ availability }: BookingAvailability, { start, end, item, service }: BookingChoice): string {
  const when = availability.type === "multi-day"
    ? formatLocal(start, { ...localDay, ...(availability.times ? localTime : {}) }, end)
    : formatLocal(start, { ...localDay, ...localTime });
  const chosen = availability.type === "appointments" ? availability.services.find(({ id }) => id === service)
    : "items" in availability ? availability.items.find(({ id }) => id === item) : undefined;
  return chosen ? `${chosen.label} · ${when}` : when;
}

/** Asks for the time, and for what else a booking needs. The same rules as the API's decide what is offered. */
export function BookingFields(props: BookingProps) {
  const { availability, now, timeZone } = props.times;
  const Fields = byType[availability.type];
  const elsewhere = localNow(timeZone) !== localNow(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return (
    <>
      <Fields {...props} />
      {elsewhere && <p className="text-small text-ink">{fill(formsText.booking.timeZone, { timeZone: zoneName(timeZone, now) })}</p>}
    </>
  );
}

function zoneName(timeZone: string, now: string): string {
  const parts = new Intl.DateTimeFormat(siteLocale, { timeZone, timeZoneName: "long" }).formatToParts(new Date(`${now}Z`));
  return parts.find(({ type }) => type === "timeZoneName")?.value ?? timeZone;
}
