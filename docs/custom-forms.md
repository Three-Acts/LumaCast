# Post a form the site designed itself

A site can send its own form to Source without setting anything up there first. Choose an ID that starts with `custom-`, in lowercase words joined by hyphens. Enquiries appear in Source under that form. The site needs the `forms` capability.

```tsx
import { createCustomFormSender } from "../../lib/custom-form";

const send = createCustomFormSender("custom-site-visit");

// In the submit handler:
await send({
  email,
  name,
  website, // the hidden honeypot input
  fields: { "Preferred date": date, Services: ["Painting", "Tiling"], "Access needed": true }
});
```

`email` and `name` are optional and let Source identify and reply to the sender. Everything else goes in `fields`. A value is text, a number, a yes or no, or a list of those.

- Send at most 40 fields, 5,000 characters in each and 16 KB in total. A site can use up to 32 different undefined form IDs.
- Leave out `revision`. It belongs to forms that have a definition in Source, which `ConfiguredForm` renders and the API checks field by field.
- Add an input named `website` that visitors cannot see or reach by keyboard, and pass its value. The API discards submissions that fill it in. Copy the one in `src/components/islands/newsletter-form.tsx`.
- Keep one sender for the form, outside the component's render. Sending the same answers again after a failed response then repeats the original request, so Source records one enquiry.
- After the promise resolves, call `recordFormSubmit("custom-site-visit", website)` from `src/lib/analytics-events.ts` with the same ID, so Google Analytics counts it under the same name as Source.
- The promise rejects with a readable `message` when the API refuses a submission. Staging and draft previews always refuse, so test against an isolated backend.

Validate answers in the form for the visitor's sake. The API enforces the limits above but cannot know which of your fields are required.

Undefined forms need an API that accepts them. Older APIs answer that the form does not exist.
