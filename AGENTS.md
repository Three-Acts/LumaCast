# Working on this website

An Astro website made from the Three Acts template. Content such as articles, products and page settings comes from Source, the agency's CMS. Layout, design and the website's own words are in this repository. Read the [README](README.md) for setup and the files in `docs` for each feature.

- Use Node.js 24. `npm run bootstrap` installs everything, and `npm run dev` runs the site on example content without any keys.
- Before you finish, run `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`. Then open the pages you changed in a browser, on a phone width too.

## Where things go

- **Words** go in `src/text`, never in a component. Lint fails on words in code. When you change a line, change it in every language folder that has it too.
- **Colours, sizes, spacing and motion** are tokens in `src/theme.css`. Lint fails on anything else.
- **Shared parts** are in `src/components/ui`. Use them before writing a new one.
- **Links and their states** use `link-text` in a sentence, `link-plain` in a menu or list, `link-mark` with it where the current page is marked, and `link-choice` for a filter or tab. What you point at fills with black. Among filters and tabs, where the filled one is chosen, it gets a box. The current page gets a square. None of them is ever an underline. They are explained in `src/styles.css`.
- **Links** inside the website need `localPath("/about")`, or `Button.Link` and `Card`, which do it for you. Otherwise a visitor loses their language.
- Use `ps-`, `me-`, `start-` and `text-start` instead of left and right, so that Arabic and Hebrew work.

## Add a language

Such as Spanish, `es`, or Arabic, `ar`.

1. Copy the files in `src/text` to `src/text/es` and translate the text after each colon. Keep the names, `{braces}` and `<tags>`.
2. `node scripts/check-text.mjs es` lists every line that still shows the original.
3. In Source, add the language under **Settings → Languages** and translate the site settings, page settings and content there. An agent can do this with the Three Acts Source tools.
4. `SITE_LANGUAGE=es npm run build && npm run preview` shows the website in Spanish. For a script that Inter doesn't have, such as Arabic or Japanese, add a typeface in `src/layouts/base-layout.astro` and `src/theme.css`.

A line or an item without a translation shows the original, so a language can go live in parts. [How languages work](docs/languages.md)

## Take care

- `vendor` and `platform-release.json` hold the platform's SDK. Upgrade it as the README describes and never edit it.
- Nothing secret belongs in a variable that starts with `PUBLIC_` or `VITE_`: visitors can read those.
- Keep every `consent` line's meaning. Each form submission is stored with the words the visitor agreed to.
