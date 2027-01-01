# Take bookings

A form in Source can also ask for a time: an appointment, a table, a session, or something for several days. The website shows what is free, and the booking arrives in Source with the visitor's answers.

The template has a working example of each type. Run `npm run dev` without any keys and open `/book`. The examples follow the SDK's own rules, with a few times taken already, and forget what you book when you reload.

| Page | Example |
| --- | --- |
| `/book/appointments` | A haircut |
| `/book/reservations` | A table |
| `/book/sessions` | A wine tasting |
| `/book/multi-day` | A cottage by the night, and a bike with its own times |

The examples disappear as soon as the website has an API: `CONTENT_SOURCE=api`, `API_ORIGIN` or `PUBLIC_API_URL`.

## Use one on a website

1. In Source, open **Forms**, add or open a form and turn on its availability. Check the site's time zone in the options menu.
2. In `src/bookings.ts`, add the form's ID under its type:

   ```ts
   const bookingForms: BookingForms = { appointments: ["custom-haircut"] };
   ```

3. Change the words of the page, such as `src/text/book-appointments.json`.

Only the types you name get a page. With one, the menu and the footer link to it. With several, they link to `/book`, which lists them. Several forms of one type share its page.

The website needs the `forms` capability and a site in the shared CMS. A website with its own database can't take bookings.

A booking form also works on any other page:

```astro
import ConfiguredForm from "../components/forms/configured.astro";

<ConfiguredForm id="custom-haircut" />
```

`PUBLIC_CONTACT_FORM_ID` puts a form on the contact page in the same way.

## What the visitor sees

| In Source | On the website |
| --- | --- |
| Appointments | A service, then a day and its times |
| Reservations | The number of people, then a day and its times. The item and the length too, where visitors choose them |
| Sessions | The number of people, then the next sessions with the slots left |
| Multi-day | The dates first, then what is free between them. The times too, where visitors choose them |

- Times are always the business's own. A visitor whose clock differs is told which time zone that is.
- Taken times stay in view and can't be chosen. A day with nothing free offers the next one that has.
- When someone else takes the time first, the visitor keeps their answers, sees what is left and chooses again.
- Name and email are required.

## Change it

Each type has its own file in `src/components/bookings`, so you can change one without touching the others.

| File | What it holds |
| --- | --- |
| `appointments.tsx`, `reservations.tsx`, `sessions.tsx`, `multi-day.tsx` | What each type asks |
| `parts.tsx` | What they share: the day with its times, the number of people, the grid of choices |
| `booking-fields.tsx` | Picks the type that Source sent |
| `booking-page.astro` | The page around the form |

To drop a type for good, delete its file and its line in `booking-fields.tsx`.

`src/lib/booking.ts` works out what can be chosen. The SDK decides what is free with the same rules as the API, so don't repeat those rules in the website. The words are under `booking` in `src/text/forms.json`, and what the API says is in `src/text/messages.json`.

The example forms are in `src/content/demo/bookings.ts`.

## Try it with Source

Run the API and Source from `three-acts-platform` with a shared database that has every update in `apps/api/schema/shared`, set `API_ORIGIN`, `PUBLIC_WORKSPACE` and `PUBLIC_SITE`, and name the forms in `src/bookings.ts`. Staging and draft previews never send bookings.
