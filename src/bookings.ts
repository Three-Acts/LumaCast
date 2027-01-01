import type { BookingType } from "@three-acts/sdk/forms";

/** The forms behind each booking page, by their ID in Source. */
type BookingForms = Partial<Record<BookingType, readonly string[]>>;

/**
 * The booking pages of this website. Name the forms that take bookings, and leave out the
 * types it doesn't need: `{ appointments: ["custom-haircut"] }`. See docs/bookings.md.
 */
const bookingForms: BookingForms = {};

/** Shown instead while the template runs on example content without an API. They are in src/content/demo/bookings.ts. */
const demoForms: BookingForms = {
  appointments: ["custom-haircut"],
  reservations: ["custom-table"],
  sessions: ["custom-tasting"],
  "multi-day": ["custom-cottage", "custom-bike"]
};

/** Whether this build answers its booking forms itself. */
export const showsDemoBookings = (env: Record<string, string | undefined>) =>
  (env.CONTENT_SOURCE || "mock") === "mock" && !env.API_ORIGIN && !env.PUBLIC_API_URL;

type BookingPage = { path: "/book" | `/book/${BookingType}`; file: string; forms: readonly string[] };

/** One page for each type. With several, `/book` comes first and lists them. */
export function listBookingPages(demo = false, forms = demo ? demoForms : bookingForms): BookingPage[] {
  const pages = (["appointments", "reservations", "sessions", "multi-day"] as const).flatMap((type): BookingPage[] => {
    const ids = forms[type] ?? [];
    return ids.length ? [{ path: `/book/${type}`, file: `book/${type}.astro`, forms: ids }] : [];
  });
  return pages.length > 1 ? [{ path: "/book", file: "book/index.astro", forms: [] }, ...pages] : pages;
}
