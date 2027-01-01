# Live data and member content

Three Acts sets up resource keys and access rules per site in the platform API. Enable `auth` for member reads. A live key can also be public. Publish the site with the usual `PUBLIC_WORKSPACE`, `PUBLIC_SITE` and `API_ORIGIN` values. The development proxy and hosted rewrites forward `/api/site/live/:key` and member requests under `/api/auth/`. For a different static host, configure the same routes or set `PUBLIC_API_URL` including `/api` and allow the site's origin on the API.

## Show a value

For a page in `src/pages/`, choose the lines you need and replace the example names with the configured keys.

```astro
---
import SiteValue from "../components/islands/site-value";
---
<SiteValue client:load source="member" name="class:notes" label="Lesson notes" />
<SiteValue client:load source="live" name="hours" label="Next session" />
<SiteValue client:load source="availability" name="morning-class" label="Places available" refreshSeconds={15} />
```

The page URL, names and labels are public. The static HTML contains a placeholder. Keep private text, downloads and credentials out of page props, static assets and published collections. A member receives the content only after the API verifies the active session, site, permission and any ownership restriction. The island displays text or numbers, including zero. It never interprets content as HTML.

Data refreshes every 30 seconds by default, measured from the last completed request. Choose 5 to 3600 seconds. Each island issues its own request, so use a single island for related fields. Reads pause while hidden or offline and resume on return. A failed check or changed account clears the previous value. A change in permissions takes effect at the API on the next request. Already delivered text can remain visible until a refresh. Draft previews and read-only staging skip the request.

## Display structured data

For a calculation or a custom layout, use `useSiteData` in a React island. Both `"member"` and `"live"` return a `ready` state with `value` of type `unknown`. The `available` field is null for resources without a counter. Check the site-specific shape and handle the other states before using a value.

```tsx
import { useSiteData } from "../../lib/use-site-data";

export function Capacity({ people }: { people: number }) {
  const entry = useSiteData("live", "morning-class", 15);
  if (entry.status === "loading") return <p>Checking places…</p>;
  if (entry.status !== "ready" || entry.available === null) return <p>Places unavailable.</p>;
  return <p>{entry.available >= people ? "Room for your group" : "Too few places"}</p>;
}
```

An estimate is only a display hint. Confirm scarce capacity on the server when the member takes action. The template pins [SDK v0.4.0-rc.4](https://github.com/Three-Acts/three-acts-sdk/releases/tag/v0.4.0-rc.4). Its `live.reserve` and `live.release` methods need the matching API routes and shared database updates through 014. Keep commerce products on the checkout inventory path.

For each new booking, generate one request ID. Save it with the entry key and quantity so the same member can retry or cancel without duplicating the booking.

```ts
const booking = { requestId: crypto.randomUUID(), quantity: 1 };
await website.live.reserve("morning-class", booking);

// On cancellation, recover the saved booking first.
await website.live.release("morning-class", booking);
```

Run `node --import tsx --test tests/site-value.test.ts` for an isolated Astro page and browser exercise using local response fixtures.
