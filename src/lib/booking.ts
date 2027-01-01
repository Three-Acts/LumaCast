import {
  addDays, asksPeople, bookableItems, bookableTimes, localDate, mostPeople, placeBooking, toLocal, toMinutes, upcomingSessions, weekday,
  type Availability, type BookableItem, type BookableTime, type BookingAvailability, type BookingRequest, type MultiDay
} from "@three-acts/sdk/forms";

/** What a visitor has chosen so far. `start` and `end` are the business's own clock time, never the visitor's. */
export type BookingChoice = {
  people: string;
  service: string;
  item: string;
  /** Minutes. Only a reservation has a choice of lengths. */
  length: number;
  /** The day whose times are shown, for appointments and reservations. */
  date: string;
  start: string;
  end: string;
};

type Daily = Exclude<Availability, MultiDay | { type: "sessions" }>;
const isDaily = (availability: Availability): availability is Daily => availability.type === "appointments" || availability.type === "reservations";

const groupOf = ({ people }: BookingChoice) => /^\d+$/.test(people.trim()) ? Number(people) : undefined;

/** The visitor's group is too large for anything here, whatever the day. */
export const groupTooLarge = (availability: Availability, choice: BookingChoice) =>
  asksPeople(availability) && (groupOf(choice) ?? 0) > mostPeople(availability);

/** The times on one day, the taken ones included. */
export function timesOn({ availability, ...context }: BookingAvailability, choice: BookingChoice, date = choice.date): BookableTime[] {
  if (!isDaily(availability) || (asksPeople(availability) && !groupOf(choice))) return [];
  return bookableTimes(availability, availability.type === "appointments" ? { date, service: choice.service } : {
    date, people: groupOf(choice), item: availability.chooseItem && choice.item ? choice.item : undefined, length: choice.length
  }, context);
}

/** The first day with something free, from `from` on. */
export function nextFreeDay(times: BookingAvailability, choice: BookingChoice, from = localDate(times.now)): string | undefined {
  const last = lastDay(times);
  for (let date = from; date <= last; date = addDays(date, 1)) {
    if (timesOn(times, choice, date).some(({ free }) => free)) return date;
  }
}

/** The last day people can book. */
export const lastDay = ({ availability, now }: BookingAvailability) => addDays(now, availability.opens);

export function sessionsFor({ availability, ...context }: BookingAvailability, choice: BookingChoice): BookableTime[] {
  return availability.type === "sessions" ? upcomingSessions(availability, context, { people: groupOf(choice) }) : [];
}

/** What is free between the two dates. Empty until both are chosen, and when they can't be booked. */
export function itemsBetween({ availability, ...context }: BookingAvailability, choice: BookingChoice): BookableItem[] {
  if (availability.type !== "multi-day" || !choice.start || !choice.end) return [];
  return bookableItems(availability, { start: choice.start, end: choice.end, people: groupOf(choice) }, context);
}

const HALF_HOUR = 30;

/** The times on a date when something can be picked up or brought back, where visitors choose them. */
export function openTimes(availability: MultiDay, date: string): string[] {
  const found = new Set<string>();
  for (const { date: only, days, from, to } of date ? availability.times ?? [] : []) {
    if (only ? only !== date : !days.includes(weekday(date))) continue;
    const start = toMinutes(`${date}T${from}`);
    const end = toMinutes(`${date}T${to}`);
    // An evening that runs past midnight carries on to the end of the day.
    for (let at = start; at <= end || (end <= start && at < toMinutes(addDays(date, 1))); at += HALF_HOUR) found.add(toLocal(at).slice(11));
  }
  return [...found].sort();
}

/** Where a form starts: the usual choices made, and the first day that has something free. */
export function firstChoice(times: BookingAvailability): BookingChoice {
  const { availability } = times;
  const groups = "items" in availability ? availability.items.flatMap(({ people }) => people ? [people.min] : []) : [];
  const choice: BookingChoice = {
    people: asksPeople(availability) ? String(Math.max(1, Math.min(...(groups.length ? groups : [1])))) : "",
    service: availability.type === "appointments" && availability.services.length === 1 ? availability.services[0].id : "",
    item: "", length: availability.type === "reservations" ? availability.length : 0, date: "", start: "", end: ""
  };
  return { ...choice, date: nextFreeDay(times, choice) ?? localDate(times.now) };
}

/**
 * What to send. A time or an item that is no longer free is left out, so a visitor never sends
 * a choice that the page no longer shows.
 */
export function bookingRequest(times: BookingAvailability, choice: BookingChoice): BookingRequest {
  const { availability } = times;
  const people = asksPeople(availability) ? { people: groupOf(choice) } : {};
  if (availability.type === "multi-day") {
    const item = itemsBetween(times, choice).find(({ free, id }) => free && id === choice.item)?.id;
    return { start: choice.start, end: choice.end, ...people, ...(item ? { item } : {}) };
  }
  const offered = isDaily(availability) ? timesOn(times, choice) : sessionsFor(times, choice);
  const time = offered.find(({ free, start }) => free && start === choice.start);
  const start = time?.start ?? "";
  if (availability.type === "sessions") return { start, ...people };
  if (availability.type === "appointments") return { service: choice.service, start };
  return { start, ...(time ? { end: time.end } : {}), ...people, ...(availability.chooseItem && choice.item ? { item: choice.item } : {}) };
}

export type BookingErrors = Partial<Record<"start" | "end" | "people" | "item" | "service", string>>;

/** What still has to be chosen, in the API's own words. */
export function bookingProblem({ availability, now }: BookingAvailability, request: BookingRequest): BookingErrors {
  const placed = placeBooking(availability, request, now);
  // not visitor text: src/text/messages.json has the website's words for it.
  const item = availability.type === "reservations" && availability.chooseItem && !request.item ? { item: "Choose what to book." } : {};
  return placed.ok ? item : { [placed.field]: placed.message, ...item };
}

export { mostPeople };
