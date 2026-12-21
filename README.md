# Three Acts Web

An Astro template for Three Acts websites. It generates published editorial pages as HTML and runs forms, accounts and commerce through the shared platform API and the official SDK. Each website owns its presentation and connects to its own registered site. [Three Acts Source](https://github.com/Three-Acts/three-acts-source) · [Three Acts API](https://github.com/Three-Acts/three-acts-api) · [Three Acts SDK](https://github.com/Three-Acts/three-acts-sdk)

## Create a website

1. Use the GitHub template to create the website repository. Run `npm run bootstrap` and `npm run dev` with Node.js 24.
2. Choose the website's capabilities in Source. Update the brand in `src/site.ts`, the visual tokens in `src/theme.css`, and the pages and views for the new site. Optional routes are under `src/feature-pages/`. [Review sample offers, support wording and the optional licence pilot](docs/sample-offers.md).
3. Register the client workspace, project and website in Source, then configure editor access and the site’s build hook on the API. Use the immutable workspace key and the site slug in the website configuration.
4. Connect the website to the correct API and media origins. Run the checks below, deploy `dist/`, and verify a publish and rebuild before handoff.

The default `CONTENT_SOURCE=mock` runs on this template's published demo fixture without service credentials. A demo with a registered runtime API reads that site's capabilities even while the content is local. Its example account, form and checkout operations still need a running local API. [Upgrade the platform SDK](#install-and-upgrade).

## Hand a static page to an editor

For a new route such as `/services`, call `staticPageMeta("/services", { title, description })` from the page and pass its `seo` to `BaseLayout`. Use public fallback copy and the exact route without a trailing slash. Register the page in the site's sitemap where appropriate. Build with `CONTENT_SOURCE=api` and deploy `three-acts-pages.json` alongside the HTML. Check that the site's API `PUBLISH_VERIFY_ORIGIN` points at that public HTTPS origin.

In Source, choose **Pages → Refresh routes** and review the path under **Needs settings**. Adding settings leaves the website defaults in place until an editor sets overrides. Publish the settings to allow indexing, subject to the site's indexing controls. A renamed route gets its own entry. Previous settings stay available under **Outside this build**.

## Preview saved drafts in Source

Run `npm run preview:drafts` in the website checkout to let authorised editors preview unpublished changes. Each request builds the installed website code against a private content snapshot. The deployable build and public API stay on published content. [Renderer setup and route mapping](docs/draft-preview.md)

## Publish to staging

Use a separate Vercel project and its own `.vercel.app` address for the staging build. Keep the public project on `CONTENT_SOURCE=api`. In the staging project set `CONTENT_SOURCE=staging`, the registered workspace and site, `API_ORIGIN`, `PUBLIC_MEDIA_ORIGIN` and a site-specific `STAGING_CONTENT_SECRET` of at least 32 random characters. Match that secret to the API's staging setting for the same site. Keep it server-side and out of `PUBLIC_*` and `VITE_*` variables. Set `VITE_SITE_URL` to the staging origin, or let Vercel supply the project address.

Choose Staging in Source to save the reviewed queue over the last published content. The build requires that snapshot and fails if it is missing or belongs to another site. The same snapshot supplies redirects and pages. The resulting `three-acts-staging.json` identifies the site and staging revision. Publishing to staging keeps the queue available for later production approval.

Staged pages disable indexing and analytics. Anyone with access to the staging site can read its rendered pages. The default website SDK transport and rewrites block account, form and commerce traffic in staging. Only enable `STAGING_INTERACTIONS=1` when the runtime uses an isolated test backend with simulated payments. Check any custom website integrations for separate API calls.

## Website capabilities

For `CONTENT_SOURCE=api`, Astro reads the registered site's capabilities through the SDK. Configure them in Source before building. The platform API uses the same settings when enforcing access. Optional routes, navigation and client-side code are included only for enabled capabilities. Changes apply to API requests independently of the website release. Rebuild the static website to publish the matching UI.

In mock mode, set `SITE_FEATURES` to a comma-separated selection. Leave it empty for an editorial-only build. Unset selection uses the `full` demo default. With an API-backed deployment either variable can assert an expected set, causing the build to fail if it differs from the API.

| Example | Selection |
| --- | --- |
| Editorial-only | Empty |
| Marketing with forms | `forms` |
| Member site with forms | `auth,forms` |
| Account and order portal | `auth,order-history` |
| Guest storefront | `commerce` |
| Storefront with accounts and forms | `auth,commerce,forms` |

Add `analytics` only where enabled for the site and configure the measurement provider in Source. [Analytics setup](docs/analytics.md) Order history requires auth. A storefront that enables both auth and commerce also includes order history for its signed-in checkout receipts. The legacy shortcut values `SITE_PRESET=full`, `marketing` and `authenticated` remain available for demos and assertions.

## Install and upgrade

Run `npm run bootstrap` on a clean checkout. The installer downloads the approved SDK release pinned in `platform-release.json`, verifies its SHA-256 and installs the lockfile. Local development can use the signed-in GitHub CLI. Set `THREE_ACTS_RELEASE_READ_TOKEN` as a CI or Vercel build secret with read access to the private SDK release. To use a locally built copy with the pinned digest, set `THREE_ACTS_RELEASE_DIR`. Update the release manifest and regenerate the npm lockfile together when adopting a new release. [SDK release instructions](https://github.com/Three-Acts/three-acts-sdk)

## Environment

Copy `.env.example` to `.env` locally and set equivalent values in the build environment for deployment.

| Variable | Value |
| --- | --- |
| `SITE_FEATURES` | Optional comma-separated selection for mock builds or assertion for API builds |
| `SITE_PRESET` | Optional legacy shortcut. Choose this or `SITE_FEATURES` |
| `CONTENT_SOURCE` | `api` for published snapshots, `staging` for the reviewed staging snapshot, or `mock` for the offline starter |
| `THREE_ACTS_RELEASE` | Set to `1` in a production build on another host to require published API content, explicit `PUBLIC_WORKSPACE` and `PUBLIC_SITE`, and a verified HTTPS canonical |
| `STAGING_CONTENT_SECRET` | Site-specific build credential used only by the staging project |
| `STAGING_INTERACTIONS` | Defaults to read-only staging. Set to `1` for an isolated test API |
| `VITE_SITE_URL` | The public HTTPS origin for canonical links, sitemap and social metadata. Production API builds check it against the site's API `PUBLISH_VERIFY_ORIGIN` or explicit `PUBLISH_CANONICAL_ORIGIN` on both revision reads. Preview aliases are exempt. |
| `PUBLIC_WORKSPACE` | The immutable client workspace key. Required for API-backed content |
| `PUBLIC_SITE` | The registered website slug. Defaults to `main` |
| `API_ORIGIN` | The shared platform API origin, without `/api`. Used by the default build client and same-origin runtime proxy |
| `CONTENT_API_ORIGIN` | Optional alternate API origin for build-time reads |
| `PUBLIC_API_URL` | Optional direct browser API base URL, including `/api`. Allow the website origin in the API’s CORS settings |
| `PUBLIC_MEDIA_ORIGIN` | The dedicated HTTPS Cloudflare R2 delivery origin with no path or trailing slash. Required for API-backed content |

Workspace and site identifiers are public routing data. Keep credentials on the platform API or an authorised server. Published pages build through the SDK and remain available if the API goes offline. Forms, account activity and checkout require a reachable API. Cart and checkout pricing use live API quotes. The existing payment mock can verify the checkout flow in a test environment.

Checkout uses the API’s delivery policy. Digital orders collect billing only. A site with `SHOP_PRICING.shipping.delivery` enabled collects the recipient separately when the billing address differs. The delivery country determines shipping charges.

Guests using hosted payment can opt in to reuse their name, email and billing address in the original tab for 15 minutes. This requires session storage, local storage and the Navigation API. The optional draft is separate from the payment reference and excludes phone, notes, payment details and any distinct recipient. Only a verified failed or expired payment can offer reuse. The store checks expiry on return and again on use, clears the draft on payment or sign-in, and requires re-entry after the window ends. The browser cannot run the store’s cleanup while away at the provider, so expired details are removed when the store resumes.

Vercel uses `vercel.ts` to forward the supported runtime API namespaces. The API applies the configured features and permissions for each request. On another host, configure equivalent same-origin rewrites or use `PUBLIC_API_URL`. Preserve the site’s current deployment until the new deployment can read published content and serve the enabled runtime features.

## Deliver media

Use the Cloudflare R2 custom domain configured on the API. Main-site media uses `/<workspace>/`; additional sites use `/<workspace>/sites/<site>/`. Store media links in Source. The template renders image, video and document URLs from the configured origin and matching site namespace.

Custom renderers can use the same checks as the template. Supply the reader’s configured origin, workspace and site. For shared media, pass the original record from `listProjectRecords` as the third argument. Omit that argument for local media.

```ts
import { resolveMediaUrl } from "@three-acts/sdk/content";

const result = resolveMediaUrl(authorRecord.values.avatar, { origin, workspace, site }, authorRecord);
const src = result.url ?? placeholder;
```

When a URL is unavailable, `result.reason` distinguishes missing media, incomplete configuration, an unapproved record and a rejected URL.

## Optional shared journal

With `CONTENT_SOURCE=api`, an agency can select this website in the project’s `journalReaders` setting. [Configure the source, collections and reader rebuilds](https://github.com/Three-Acts/three-acts-api/blob/main/docs/project-content.md). The build reads the selected journal through the reader’s website identity. The journal, author pages and related article cards use published articles, authors and categories from one source. Keep the template’s original mapped images when rendering covers and portraits so the SDK can check the delivery origin and source namespace. The reader keeps its own theme, site settings and shop. Draft previews and staging snapshots remain local.

## Verify

```sh
npm run bootstrap
npm run lint
npm run typecheck
npm test
npm run build
npm run preview
```

For a release, preview the selected capability profile and check its actual routes, navigation, forms and any enabled account or checkout flow with test data. Storage now scopes carts, guest confirmations and shopper sessions to the configured workspace and website. Existing browsers with unscoped values start a fresh cart and session when first moving to scoped configuration.
