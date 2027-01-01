import assert from "node:assert/strict";
import test from "node:test";
import { createApiClient } from "@three-acts/sdk";
import { formsApiPaths, placeBooking, type Availability, type BookingAvailability, type BusyTime, type FormDefinition } from "@three-acts/sdk/forms";
import { listBookingPages } from "../src/bookings";
import { answerBooking, demoBookingForms } from "../src/content/demo/bookings";
import { bookingProblem, bookingRequest, firstChoice, itemsBetween, nextFreeDay, openTimes, sessionsFor, timesOn } from "../src/lib/booking";
import { configureSiteCapabilities, getOptionalRoutes } from "../src/site-capabilities";

// A Tuesday.
const now = "2026-12-29T10:00";
const rules = { closed: [], opens: 30, closes: 60 };
const everyDay = [1, 2, 3, 4, 5, 6, 7];
const times = (availability: Availability, busy: BusyTime[] = []): BookingAvailability => ({ availability, busy, now, timeZone: "Africa/Johannesburg" });
const taken = (resource: string, start: string, until: string, amount = 1): BusyTime => ({ resource, start, until, amount });

/** What the page offers must be what the API accepts. */
function accepted(form: BookingAvailability, request: ReturnType<typeof bookingRequest>) {
  assert.deepEqual(bookingProblem(form, request), {});
  assert.equal(placeBooking(form.availability, JSON.parse(JSON.stringify(request)), now).ok, true, JSON.stringify(request));
}

test("an appointment starts on the first day with a free time and never sends a taken one", () => {
  const salon = times({
    type: "appointments", services: [{ id: "cut", label: "Cut", length: 60 }], atOnce: 1,
    times: [{ id: "a", days: [3, 4], from: "09:00", to: "11:00" }], ...rules
  }, [taken("", "2026-12-30T09:00", "2026-12-30T11:00")]);
  const choice = firstChoice(salon);
  assert.equal(choice.service, "cut", "the only service is chosen already");
  assert.equal(choice.date, "2026-12-31", "Wednesday is full");
  assert.deepEqual(timesOn(salon, choice, "2026-12-30").map(({ free }) => free), [false, false]);
  accepted(salon, bookingRequest(salon, { ...choice, start: "2026-12-31T10:00" }));
  const full = bookingRequest(salon, { ...choice, date: "2026-12-30", start: "2026-12-30T09:00" });
  assert.equal(full.start, "");
  assert.deepEqual(bookingProblem(salon, full), { start: "Choose a time." });
});

test("a reservation follows the group, the length and the chosen item", () => {
  const restaurant = times({
    type: "reservations", chooseItem: true, length: 60, maxLength: 120,
    items: [{ id: "two", label: "Table for two", quantity: 1, people: { min: 1, max: 2 } }, { id: "six", label: "Table for six", quantity: 1, people: { min: 3, max: 6 } }],
    times: [{ id: "a", days: everyDay, from: "18:00", to: "20:00" }], ...rules
  });
  const choice = { ...firstChoice(restaurant), people: "4", item: "six", length: 120, start: "2026-12-29T18:00" };
  const request = bookingRequest(restaurant, choice);
  assert.deepEqual(request, { start: "2026-12-29T18:00", end: "2026-12-29T20:00", people: 4, item: "six" });
  accepted(restaurant, request);
  assert.equal(nextFreeDay(restaurant, { ...choice, item: "two" }), undefined, "four people don't fit a table for two");
  assert.deepEqual(bookingProblem(restaurant, bookingRequest(restaurant, { ...choice, item: "" })), { item: "Choose what to book." });
  assert.deepEqual(timesOn(restaurant, { ...choice, people: "" }), []);
});

test("a session needs room for the whole group", () => {
  const tasting = times({ type: "sessions", times: [{ id: "a", days: everyDay, from: "15:00", to: "16:00", slots: 4 }], ...rules }, [taken("a", "2026-12-29T15:00", "2026-12-29T16:00", 3)]);
  const choice = { ...firstChoice(tasting), people: "2" };
  const [today, tomorrow] = sessionsFor(tasting, choice);
  assert.deepEqual([today.left, today.free, tomorrow.free], [1, false, true]);
  assert.equal(bookingRequest(tasting, { ...choice, start: today.start }).start, "");
  accepted(tasting, bookingRequest(tasting, { ...choice, start: tomorrow.start }));
});

test("a booking over several days offers what is free between the dates", () => {
  const cottages = times({
    type: "multi-day", minimum: 2, start: "15:00", end: "10:00",
    items: [{ id: "oak", label: "Oak", quantity: 1 }, { id: "barn", label: "Barn", quantity: 1 }], ...rules
  }, [taken("oak", "2027-01-05T15:00", "2027-01-08T10:00")]);
  const choice = { ...firstChoice(cottages), start: "2027-01-07", end: "2027-01-09" };
  assert.deepEqual(itemsBetween(cottages, choice).map(({ free }) => free), [false, true]);
  assert.deepEqual(bookingProblem(cottages, bookingRequest(cottages, { ...choice, item: "oak" })), { item: "Choose what to book." });
  accepted(cottages, bookingRequest(cottages, { ...choice, item: "barn" }));

  const rental = { type: "multi-day", minimum: 1, items: [{ id: "bike", label: "Bike", quantity: 5 }], times: [{ id: "a", days: [2, 3], from: "08:00", to: "09:30" }], ...rules } as const;
  const bikes = times({ ...rental, items: [...rental.items], times: rental.times.map((time) => ({ ...time, days: [...time.days] })) });
  assert.ok(bikes.availability.type === "multi-day");
  assert.deepEqual(openTimes(bikes.availability, "2027-01-05"), ["08:00", "08:30", "09:00", "09:30"]);
  assert.deepEqual(openTimes(bikes.availability, "2027-01-07"), [], "closed on Thursdays");
  accepted(bikes, bookingRequest(bikes, { ...firstChoice(bikes), start: "2027-01-05T08:30", end: "2027-01-06T09:00", item: "bike" }));
});

test("each booking type with a form gets its page, and a list of them when there are several", () => {
  const paths = (forms: Parameters<typeof listBookingPages>[1]) => listBookingPages(false, forms).map(({ path }) => path);
  assert.deepEqual(paths({}), []);
  assert.deepEqual(paths({ sessions: ["custom-tasting"] }), ["/book/sessions"]);
  assert.deepEqual(paths({ sessions: ["custom-tasting"], appointments: ["custom-haircut"] }), ["/book", "/book/appointments", "/book/sessions"]);
});

test("the example pages stay out of a website that has an API", () => {
  const paths = (features: string[], env: Record<string, string>) =>
    getOptionalRoutes(configureSiteCapabilities(features, "test"), env).map(([path]) => path).filter((path) => path.startsWith("/book"));
  assert.equal(paths(["forms"], {}).length, 5);
  assert.deepEqual(paths([], {}), []);
  for (const env of [{ CONTENT_SOURCE: "api" }, { API_ORIGIN: "https://api.example.com" }, { PUBLIC_API_URL: "https://api.example.com/api" }]) {
    assert.deepEqual(paths(["forms"], env), [], JSON.stringify(env));
  }
});

/** The form's own requests, answered by the examples. */
const { apiFetch } = createApiClient({
  baseUrl: "https://example.invalid/api", workspace: "example", site: "main",
  fetch: async (url, init) => await answerBooking(url, init, new Date(`${now}:00+02:00`)) ?? new Response(null, { status: 599 })
});
const book = (id: string, booking: ReturnType<typeof bookingRequest>, key = crypto.randomUUID()) => apiFetch(formsApiPaths.submit(), {
  method: "POST", headers: { "Idempotency-Key": key },
  body: JSON.stringify({ form: id, revision: "example", email: "ana@example.com", name: "Ana", fields: {}, booking })
});

test("every example can be booked, and what it books is taken afterwards", async () => {
  const types = new Set<string>();
  for (const { id } of demoBookingForms) {
    const definition = await apiFetch<FormDefinition>(formsApiPaths.definition(id));
    const read = () => apiFetch<BookingAvailability>(formsApiPaths.availability(id));
    const before = await read();
    assert.equal(definition.id, id);
    types.add(before.availability.type);
    const { availability } = before;
    let choice = firstChoice(before);
    if (availability.type === "appointments") choice = { ...choice, service: availability.services[0].id };
    if (availability.type === "sessions") {
      const { start } = sessionsFor(before, choice).find(({ left }) => left > 0)!;
      choice = { ...choice, start };
    } else if (availability.type === "multi-day") {
      const time = availability.times ? "T08:00" : "";
      choice = { ...choice, start: `2027-01-12${time}`, end: `2027-01-14${time}` };
      choice = { ...choice, item: itemsBetween(before, choice).find(({ free }) => free)!.id };
    } else {
      const date = nextFreeDay(before, choice, choice.date)!;
      choice = { ...choice, date, start: timesOn(before, { ...choice, date }).find(({ free }) => free)!.start };
    }
    const request = bookingRequest(before, choice);
    const key = crypto.randomUUID();
    await book(id, request, key);
    await book(id, request, key);
    assert.equal((await read()).busy.length, before.busy.length + 1, `${id} books once`);
  }
  assert.deepEqual([...types].sort(), ["appointments", "multi-day", "reservations", "sessions"]);
});

test("an example refuses a time that is taken, as the API does", async () => {
  const request = { start: "2026-12-30T09:45", service: "cut" };
  await assert.rejects(book("custom-haircut", request), (error) => (error as { code?: string }).code === "booking_full");
});
