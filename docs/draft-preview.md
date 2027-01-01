# Preview saved changes in the website

Source can display the website with an editor's saved changes before publishing. The API checks the editor's workspace and site, collects the current editorial records and posts them to the matching Web renderer. Each preview uses the trusted website checkout installed on that renderer. Updating the renderer when the website changes keeps the preview in sync with the intended website revision.

## Start a local preview

Use a disposable development site with signed CMS login. Install the pinned packages in each checkout first. Generate a unique server secret once with `openssl rand -hex 32` and put the same value in the two server environments. Keep it out of Git, browser variables and the static deployment.

| Process | Settings | Start |
| --- | --- | --- |
| Web renderer | `PUBLIC_WORKSPACE=default`, `PUBLIC_SITE=main`, `DRAFT_PREVIEW_SECRET` and the website's `PUBLIC_MEDIA_ORIGIN` | `npm run preview:drafts` |
| API | `DRAFT_PREVIEW_ORIGIN=http://127.0.0.1:4322` and `DRAFT_PREVIEW_SECRET` | `npm run dev` |
| Source | `VITE_CMS_BACKEND=rest` and `API_ORIGIN=http://localhost:5175` | `npm run dev` |

Use the same HTTPS media origin as the website build. Without it, local previews omit CMS images. The preview process defaults to loopback. Set `DRAFT_PREVIEW_PORT` to change the port. The ordinary Astro dev server and static preview command have separate purposes and can run independently.

In Source, open a record and click the play icon. A selected page or item with a generated detail route opens directly. Saved FAQ entries open on the FAQ page, and visible testimonials open on the About page. Other items without a route open Home. The language chosen in Source decides which language opens. Use the centre picker to see other static or CMS pages, the adjacent icon to refresh the snapshot, and the device controls to check widths. Click the play icon again to return to editing. Site and page settings need to be saved before preview.

## Run for an actual site

- Use a separate Node 24 service for each trusted site checkout with its pinned dependencies and a writable, private temporary directory. Put it behind TLS and restrict access to `POST /render` to the platform API. Set `DRAFT_PREVIEW_HOST` for the service listener if necessary. Use a different secret per site, an independent environment without production credentials, and the site's immutable workspace key and site slug.
- Set the API's site-prefixed origin and secret per the [API preview guide](https://github.com/Three-Acts/three-acts-api/blob/main/docs/cms/saved-preview.md). Configure the renderer with the same media origin and public website URL as the deployed site. Browser requests for approved public fonts and images must be able to reach their serving origins over HTTPS. Some browsers block loopback asset loads inside an isolated frame.
- Redeploy the renderer from the approved website revision when its code changes. Only reviewed code belongs in this service. The CMS cannot choose a repository or execute a branch. Draft data is sent only to the server configured for that site. Keep request bodies and rendered HTML out of proxy logs and caches.
- The renderer copies the website source, Astro config and public assets into a fresh directory, creates temporary HTML with inlined styles, and returns one page plus its built JavaScript modules. Module source is base64-encoded in the private `POST /render` response. Relative imports are rewritten to preview-only module aliases. The response includes only Astro's installed island hydration runtime and its five client directives, never scripts extracted from rendered HTML. The temporary build directory is removed after the response is prepared. A renderer that is killed mid-build leaves it behind, so the next start removes abandoned `three-acts-render-*` directories. JavaScript is capped at 160 modules and 1.4 MiB of base64. The six trusted scripts are each limited to 32 KiB. JavaScript modules, HTML and draft data are not served by `GET`. Build and preview caches are separate. A renderer accepts one build at a time, with an 18-second Astro timeout. The API and renderer hold the complete input in memory. The returned page, its paths and modules still have their own response limits.
- Update the renderer before sending larger snapshots. It accepts authenticated input up to the Node string limit by default. Set `DRAFT_PREVIEW_MAX_BYTES` to a smaller positive number of bytes to suit the host. A larger request then returns HTTP 413. Check the proxy and test a representative full-site build on that machine before enabling access.

## Adapt a client website

Update `selectedPage` in [render.mjs](../scripts/draft-preview/render.mjs) and [detail-routes.ts](../src/content/detail-routes.ts) to match the client's Astro routes. Include any additional trusted build files in the worker's copy list. Read through the usual SDK-backed `getContent()` loaders. The private transport substitutes working values for site content during this build only. A template that independently calls a live API will still see its live data. Shared project drafts and arbitrary external scripts are outside this preview.

An empty, malformed or duplicate slug is excluded from routed content so that other pages can still render. Selecting that item opens Home. The preview also opens Home for slugs with spaces, most punctuation, accented or non-English letters, although the published site builds those pages. A deleted record or an explicitly requested page that is missing still shows a missing-page message in Source.

The renderer matches `detailRoutes` to generated CMS pages. For static pages it reads the temporary draft build's `three-acts-pages.json` and checks the file exists for each path. Keep using `staticPageMeta` for new pages so their saved settings are discoverable. Each `pageRecords` entry links a path to its owner. The API resolves the corresponding Source name, collection and publish status from the scoped snapshot. Keep the page's SEO title separate. A preview renders one language, and its paths include that language, such as `/fr/about`.

The frame is deliberately read-only. Astro islands can hydrate so the preview reflects the website's built components, while the runtime SDK transport returns a local 403 for every API request with a draft-preview read-only message. Authentication, forms, account changes and checkout cannot reach the API. Use the picker or an internal link to navigate between saved pages. Native controls and local component interactions remain available. External scripts and analytics stay disabled. Only the targeted record is included from the explicitly unpublished state. Draft, queued and published records use the latest saved fields. The result can include unfinished drafts outside the next publication batch.
