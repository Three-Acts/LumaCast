# LumaCast

[Website](https://lumacast-tawny.vercel.app) · [Source](https://source.threeacts.dev/workspaces/three-acts/lumacast) · [Vercel](https://vercel.com/craig-chihururu/lumacast) · [Web checks](https://github.com/Three-Acts/LumaCast/actions/workflows/ci.yml)

The LumaCast website is a static Astro site with a React documentation search. The site's pages, theme and editorial model are in `src/luma`, and its own words are in `src/text/luma.json`. Astro selects this directory for workspace `three-acts` and site `lumacast`. Other site profiles use the Three Acts Web routes in `src/pages` for platform tests.

## Run locally

Use Node.js 24. On a fresh checkout, run the following commands.

```sh
cp .env.example .env
npm run bootstrap
npm run dev
```

Keep both public identifiers from `.env.example`. The public build reads Source through the pinned SDK. LumaCast serves its light and dark images from Cloudflare R2 through `PUBLIC_MEDIA_ORIGIN`. [Geist](public/geist-license.txt) loads from the build. No Figma session or temporary image URL is needed.

## Website images

Use the LumaCast media library in Three Acts Source for the SVG icons and WebP images. They are stored in the dedicated `lumacast` bucket under `media/`. The public origin is `https://lumacast-assets.threeacts.dev`. The website keeps only a filename-to-object-key lookup in `src/luma/media-paths.json`. The homepage, documentation, backgrounds, favicon and social preview use this lookup at build time. Old `/media/` links redirect to Cloudflare.

Use **Replace** on the relevant image in Source. Review the replacement and publish to staging or production. The build resolves the original key to the approved file automatically, including after multiple replacements. Each theme has its own image. Keep the original entry and file for older releases and shared links.

## Edit in Source

Open the [LumaCast project](https://source.threeacts.dev/workspaces/three-acts/lumacast). The field definitions in [schema.json](src/luma/schema.json) mirror six custom collections. Website builds only read content.

| Collection | Editing guidance |
| --- | --- |
| Guides | A unique slug makes a page under `/docs`. Set the sidebar group and reading order. Keep each group together. Search, contents and previous/next links rebuild automatically. The docs landing page opens the first guide. |
| Pages and sections | Keep existing slugs. Edit the homepage, reusable calls to action, page introductions and policy information. |
| Product tour | Keep `show`, `stream` and `automations`. Enter four captions per workspace in screenshot order, one per line. The first sentence is bold. |
| Navigation | Use a site path without a trailing slash. Set display order and toggle header visibility. The download link has a dedicated header button. |
| Release notes | Use a Cast version such as `0.6.6`, a date in `YYYY-MM-DD` and one change per line. Installers can only come from a listed release. |
| Installers | Enter exact [release filenames](https://github.com/IT-PSAPE/LumaCast/releases), requirements and, if known, sizes in MB. The version in the filename sets the download link. Use the newest release that has an installer for that platform: releases can leave one out, and their notes say so. At least one installer must be from the newest release, and the page shows the version of an older one. Update installers and release notes together. Check the signing notice and install guide with each release. |

In guides and information pages, start each paragraph on a new line. Use `## Heading` for a linked section, `> Note` for an aside, backticks for keys and `[Download](/download)` for links. Links can point to a site path or a path under the product GitHub repository. Place `!canvas|Image description` on its own line to add a figure. Images include `canvas`, `tools`, `layers`, `zoom` and each tour slug followed by 1 through 4.

### Inspect saved drafts locally

With an authorised Source session supplied to the local process as `SOURCE_SESSION_TOKEN`, run `npm run review:source`. Open [the local preview](http://127.0.0.1:4328/) directly. Restart the process to refresh the snapshot. It reads the site's saved records, builds in a temporary directory and serves the result from memory on loopback. Keep the session out of files, build environments and browser variables. The separate [Source renderer](docs/draft-preview.md) handles individual preview requests for configured editors.

### First publication

The initial empty public revision uses the public copy from `launch.json`, `pages.json` and `guides.json`. A build can use that copy only when all six collections are empty at that exact revision. Publish the complete set together for the first release. Subsequent revisions require complete published content. A missing collection, broken internal article link or inconsistent installer filename fails the build. Draft builds always use the private snapshot.

## Deploy

[Vercel’s Git integration](https://vercel.com/craig-chihururu/lumacast/settings/git) deploys pushes to `main` to production. To rebuild the current commit with newly published content, open [Deployments](https://vercel.com/craig-chihururu/lumacast/deployments) and choose **Redeploy** on the current production deployment.

GitHub Actions runs lint, type checking, tests and a production build independently. **Web checks → Run workflow** reruns those checks without deploying.

A rebuild cannot publish a draft. The optional verified publishing workflow in Source requires additional configuration on the API. Keep the public values in `.env.example` and Vercel aligned when changing domains and update the API verification origin.

The parts shared with the website template are explained in `docs`, such as [languages](docs/languages.md), [analytics](docs/analytics.md) and [draft previews](docs/draft-preview.md).

For page metadata, choose **Pages → Refresh routes** in Source after deploying. The site exports route defaults in `three-acts-pages.json`. Review indexing and any overrides before publishing.

## Install and upgrade

The installer verifies the SDK in `vendor/` against the SHA-256 in `platform-release.json` before installing from the lockfile. Update the archive, manifest and lockfile together when upgrading. The signed-in GitHub CLI can download a new release locally. [SDK release instructions](https://github.com/Three-Acts/three-acts-platform/blob/main/packages/sdk/README.md#develop-and-release)

## Verify

```sh
npm run lint
npm run typecheck
npm test
THREE_ACTS_RELEASE=1 npm run build
npm run check:layout
npm run preview
```

Check both themes at phone and desktop widths. Test the three tours, keyboard navigation, a documentation search with Cmd or Ctrl + K, a deep link and each installer target. Review the product requirements and policy wording before publication.
