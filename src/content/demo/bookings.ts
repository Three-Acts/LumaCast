import {
  addDays, bookableTimes, busyTime, localNow, parseAvailability, placeBooking, takeFirstFree, toLocal, toMinutes, validateConfiguredSubmission, weekday,
  type Availability, type Booking, type BusyTime, type FormDefinition
} from "@three-acts/sdk/forms";

/**
 * Answers the example booking forms as the API would, with the SDK's own rules, so that they work
 * without an API or an account. What a visitor books is forgotten when the page reloads.
 */
const timeZone = "Africa/Johannesburg";
const everyDay = [1, 2, 3, 4, 5, 6, 7];
const rules = { closed: [], opens: 60, closes: 120 };

const form = (id: FormDefinition["id"], label: string, availability: Availability, fields: FormDefinition["fields"] = []): FormDefinition =>
  ({ id, label, revision: "example", fields, availability: parseAvailability(availability) });

export const demoBookingForms: readonly FormDefinition[] = [
  form("custom-haircut", "Book a haircut", {
    type: "appointments", atOnce: 1, ...rules,
    services: [{ id: "cut", label: "Cut", length: 45 }, { id: "colour", label: "Colour", length: 120, break: 15 }, { id: "beard", label: "Beard trim", length: 30 }],
    times: [{ id: "week", days: [1, 2, 3, 4, 5], from: "09:00", to: "17:00" }, { id: "saturday", days: [6], from: "09:00", to: "13:00" }]
  }, [{ key: "notes", label: "Notes", type: "textarea" }]),
  form("custom-table", "Reserve a table", {
    type: "reservations", length: 90, maxLength: 150, ...rules,
    items: [
      { id: "two", label: "Table for two", quantity: 2, people: { min: 1, max: 2 } },
      { id: "four", label: "Table for four", quantity: 2, people: { min: 2, max: 4 } },
      { id: "eight", label: "Table for eight", quantity: 1, people: { min: 5, max: 8 } }
    ],
    times: [{ id: "lunch", days: [5, 6, 7], from: "12:00", to: "15:00" }, { id: "dinner", days: everyDay, from: "18:00", to: "22:00" }]
  }, [{ key: "allergies", label: "Allergies", type: "text" }]),
  form("custom-tasting", "Wine tasting", {
    type: "sessions", ...rules,
    times: [{ id: "morning", days: [5, 6, 7], from: "11:00", to: "12:30", slots: 12 }, { id: "afternoon", days: [6, 7], from: "15:00", to: "16:30", slots: 8 }]
  }),
  form("custom-cottage", "Stay in a cottage", {
    type: "multi-day", minimum: 2, start: "15:00", end: "10:00", ...rules,
    items: [
      { id: "oak", label: "Oak cottage", quantity: 1, people: { min: 1, max: 4 } },
      { id: "barn", label: "The barn", quantity: 1, people: { min: 1, max: 8 } }
    ]
  }),
  form("custom-bike", "Rent a bike", {
    type: "multi-day", minimum: 1, ...rules,
    items: [{ id: "mountain", label: "Mountain bike", quantity: 5 }, { id: "electric", label: "Electric bike", quantity: 2 }],
    times: [{ id: "shop", days: [1, 2, 3, 4, 5, 6], from: "08:00", to: "17:00" }]
  })
];

/** A few times that are taken already, so that each example shows what full looks like. */
function takenAlready(availability: Availability, now: string): BusyTime[] {
  const days = Array.from({ length: 14 }, (_, offset) => addDays(now, offset));
  const taken = (resource: string, start: string, minutes: number, amount = 1): BusyTime =>
    ({ resource, start, until: toLocal(toMinutes(start) + minutes), amount });
  switch (availability.type) {
    case "appointments": return days.flatMap((day) => [taken("", `${day}T09:45`, 45), taken("", `${day}T13:30`, 90)]);
    case "reservations": return days.flatMap((day) => availability.items.map(({ id, quantity }) => taken(id, `${day}T19:00`, 60, quantity)));
    case "sessions": return days.flatMap((day, index) => bookableTimes(availability, { date: day }, { now, busy: [] })
      .map(({ start }) => taken(start.endsWith("11:00") ? "morning" : "afternoon", start, 90, start.endsWith("11:00") ? (index * 5) % 11 : 8)));
    default: {
      const monday = days.find((day) => weekday(day) === 1)!;
      return [taken(availability.items[0].id, `${addDays(monday, 7)}T08:00`, 4 * 1440, availability.items[0].quantity)];
    }
  }
}

const made = new Map<string, Booking[]>();
const receipts = new Map<string, Response>();

const refuse = (status: number, code: string, message: string, details?: Record<string, string>) =>
  Response.json({ ok: false, error: { code, message, details } }, { status });
const accept = (data: unknown) => Response.json({ ok: true, data });

/** Nothing when the request isn't for one of the examples. */
export async function answerBooking(input: RequestInfo | URL, init?: RequestInit, at = new Date()): Promise<Response | undefined> {
  const url = new URL(input instanceof Request ? input.url : input, "https://example.invalid");
  const route = /\/forms\/(definitions|availability|submit)$/.exec(url.pathname)?.[1];
  if (!route) return undefined;
  const body = route === "submit" ? JSON.parse(String(init?.body)) : { form: url.searchParams.get("form") };
  const definition = demoBookingForms.find(({ id }) => id === body.form);
  if (!definition?.availability) return undefined;
  if (route === "definitions") return accept(definition);

  const { availability, id } = definition;
  const now = localNow(timeZone, at);
  const bookings = made.get(id) ?? [];
  const busy = [...takenAlready(availability, now), ...bookings.map(busyTime)];
  if (route === "availability") return accept({ availability, timeZone, now, busy });

  // Sending the same answers again after a lost reply books once.
  const key = new Headers(init?.headers).get("idempotency-key") ?? crypto.randomUUID();
  const receipt = receipts.get(key);
  if (receipt) return receipt.clone();
  const checked = validateConfiguredSubmission(definition, body);
  if (!checked.ok) return refuse(400, "validation_error", "Check your answers.", checked.errors);
  const placed = placeBooking(availability, body.booking, now);
  if (!placed.ok) return refuse(400, "validation_error", placed.message, { [`booking.${placed.field}`]: placed.message });
  const booking = takeFirstFree(placed.value, busy);
  if (!booking) return refuse(409, "booking_full", "This time has just been taken. Choose another one.");
  made.set(id, [...bookings, booking]);
  const answer = accept({ received: true, submissionId: key });
  receipts.set(key, answer.clone());
  return answer;
}

