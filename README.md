# LumaCast

[Website](https://lumacast-tawny.vercel.app) · [Source](https://source.threeacts.dev/workspaces/three-acts/lumacast) · [Vercel](https://vercel.com/craig-chihururu/lumacast) · [Web checks](https://github.com/Three-Acts/LumaCast/actions/workflows/ci.yml)

LumaCast starts with the [Three Acts Web](https://github.com/Three-Acts/three-acts-web) Astro template. Its editorial content comes from the `lumacast` website in the Three Acts workspace and LumaCast project. Site settings are in `src/site.ts` and the design is still the template default.

## Run locally

Use Node.js 24. On a fresh checkout, run the following commands.

```sh
cp .env.example .env
npm run bootstrap
npm run dev
```

The example settings are public identifiers. Use `CONTENT_SOURCE=mock` to develop with sample content offline. A production build reads published content from the shared API. This public repository includes the compiled SDK package under `vendor/`. Keep credentials out of the repository and only commit SDK releases approved for public distribution.

## Deploy

[Vercel’s Git integration](https://vercel.com/craig-chihururu/lumacast/settings/git) deploys pushes to `main` to production. To rebuild the current commit with newly published content, open [Deployments](https://vercel.com/craig-chihururu/lumacast/deployments) and choose **Redeploy** on the current production deployment.

GitHub Actions runs lint, type checking, tests and a production build independently. **Web checks → Run workflow** reruns those checks without deploying.

A rebuild cannot publish a draft. The optional verified publishing workflow in Source requires additional configuration on the API. Keep the public values in `.env.example` and Vercel aligned when changing domains and update the API verification origin.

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

The installer verifies the SDK in `vendor/` against the SHA-256 in `platform-release.json` before installing from the lockfile. Update the archive, manifest and lockfile together when upgrading. The signed-in GitHub CLI can download a new release locally. [SDK release instructions](https://github.com/Three-Acts/three-acts-sdk)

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
