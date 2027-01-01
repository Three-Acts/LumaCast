# Website languages

The default language and any others are set in Source under **Settings → Languages**. Editors translate content there with the language switcher. Publishing rebuilds the website with each language at its own address: `/about` in the default language, `/fr/about` in French.

## How it is built

`astro build` renders the default language, then runs once more for each other language with `SITE_LANGUAGE` set. Each run writes a complete website into its own folder. Scripts and styles are shared, and so are `sitemap.xml`, `robots.txt`, `llms.txt` and `404.html`. A page is written once and never has to know about other languages. The build stops if the website already has a page at `/fr`.

Which language a visitor sees is only decided in a build, because `astro dev` serves one language. To work on one language locally, run `SITE_LANGUAGE=fr npm run build` and `npm run preview`. Links on those pages include `/fr`, so use `npm run build` with the languages set in your content to follow them.

## What to do when changing the website

- **Links.** `Button.Link`, `Card`, `Tile`, `Breadcrumb` and `Prose` keep visitors in their language. Wrap any other internal address in `localPath`: `<a href={localPath("/about")}>`. `tests/languages.test.ts` follows every link on a French website and fails if one leaves it.
- **Words.** Never write them in a component. Put them in [src/text](../src/text), as described below. `npm run lint` fails when words are left in code.
- **Design.** Use `byLanguage` for anything else that differs, such as a number, a component or a class name: `byLanguage({ ja: "max-w-measure" }, "max-w-narrow")`. In CSS, use `:lang(ja)`.

Content from Source arrives in the right language through the usual loaders. Anything not translated keeps the original.

## The website's own words

Everything a visitor reads or hears that doesn't come from Source is in `src/text`: a file for each page or part of the website, such as `about.json`, `cart.json` and `layout.json`. A page's file is named after its address: `/services/web` has `services-web.json`, and the home page `home.json`. `common.json` holds what several of them share, and `messages.json` the messages that the platform itself sends, such as "Incorrect email or password." In that file the name of each line is the exact message. One that isn't listed shows in English.

```tsx
import text from "../../text/cart.json";

<h1>{text.title}</h1>
<p>{fill(text.contact, { email })}</p>                {/* "Email {email}." */}
<p>{formatCount(text.items, count)}</p>               {/* { "one": "{count} item", "other": "{count} items" } */}
<p>{rich(text.terms, { link: (words) => <a href={localPath("/terms")}>{words}</a> })}</p>   {/* "Read the <link>terms</link>." */}
```

Write whole sentences, also around a value or a link, because other languages order them differently. A list is a group of named lines, not an array, so that adding one never shifts the others.

### Translate a page

1. Copy its file into a folder named after the language, such as `src/text/fr/about.json` or `src/text/pt-BR/about.json`.
2. Translate the text after each colon. Keep the names before it, and everything in `{braces}` and `<brackets>`.
3. Run `npm run lint`. It names every line that doesn’t fit the original, and says how many are left. `node scripts/check-text.mjs fr` lists them.

A line that is missing or blank shows the original, so a file can be translated in parts. One that is blank in the original, such as `replies` in `layout.json`, is optional: nothing shows until you fill it in. Keep a line that is the same in both languages, such as "FAQ": a page counts as translated when every line is there. A count can take the forms its language has (`zero`, `one`, `two`, `few`, `many`), and always `other`. Countries, dates and prices follow the language by themselves. Keep the meaning of every `consent` line, because each submission is stored with the version of the text that the visitor agreed to.

The build puts each language's words in its own pages, so components never choose a language and visitors only download the words they read.

## Before a new language goes live

1. Translate the site settings, page settings and content in Source.
2. Translate `src/text`. Start with `analytics.json`, because visitors have to be able to read what they agree to. Then `layout.json`, `common.json`, `forms.json` and `home.json`.
3. Translate the other pages. Until a page's file is complete, search engines are only sent to the original.
4. If a language goes by country, show the language picker.

## Search engines

A page is offered to search engines in a language only when it can be read in it:

| Page | Counts as translated when |
| --- | --- |
| An article, product, author or category | All of its main text is translated. |
| The FAQ, journal and shop lists | More than half of the items are. |
| Any other page | Every line of its file in `src/text` is. |

Translated pages name themselves as canonical, link to each other with `hreflang` and are listed in the sitemap. Any other page still opens, marks its content as the default language and names the original as canonical. A page whose canonical address points elsewhere is not offered in other languages.

## Which language a visitor sees

`src/lib/visitor-language.js` runs before a page is drawn, on websites with more than one language. It opens the page that was already built for that language and never changes text in place. It only acts for someone arriving from elsewhere at a default-language address, in this order:

1. The language they picked before. On the way back to the cart, checkout or account, such as from a payment page, the language they were reading comes first.
2. A language that goes by **country**, when they are in one of its countries. When several languages name that country, the one their browser asks for wins, then the first.
3. The languages their **browser** asks for, in its order. A close variety counts: a Canadian French browser gets French, and one set to European Portuguese gets Brazilian Portuguese if that is what the website has. A language set to **both** also needs the country to match.
4. A language set to **browser language, then country**, when they are in one of its countries.
5. The default language.

The rules are set for each language in Source under **Settings → Languages**. A language set to **never** is only reached by choosing it or following a link to it.

A link to `/fr/about` always opens French, but reading it is not a choice: an English speaker who then opens `/about` gets English. Links inside the website keep the language being read, and going back returns to the page as it was. The picker keeps the rest of an address, such as an order or a filter. The page for an unknown address is in the default language, and its links lead back to the visitor's own. Crawlers are never moved, so every address stays reachable. The language is kept in the browser's storage under `three-acts:language`. A handwritten link to another language, such as `/fr/about` or its default version `/about`, needs `data-language="fr"` or `data-language="en"` to count as a choice. Where the visitor came from is kept for the next page, so analytics doesn't mistake the move for a visit without a source.

**Countries.** A static page can't see where a visitor is. For the countries a rule names, the build adds routes to the Vercel output that read `x-vercel-ip-country` and set a `three-acts-country` cookie, which lasts a minute. Websites without such a rule set no cookie. On another host, set the same cookie at its edge. Without it, rules about countries match nobody and the others still work.

**Right to left.** Pages in Arabic, Hebrew, Persian and Urdu get `dir="rtl"`. Use classes that follow it, such as `ps-md`, `end-0` and `text-start`, instead of `pl-md`, `right-0` and `text-left`.

**Language picker.** Off by default. **Show a language picker** in Source adds it to the header and the mobile menu. Show it when a language goes by country. Otherwise a traveller, or anyone there who speaks another language, can't leave it.

## Moved addresses

Redirects in Source and old article addresses work in every language: a redirect from `/old` to `/new` also sends `/fr/old` to `/fr/new`. One route covers every language, because Vercel allows 2,048 in a deployment. The addresses the first FAQ translations had, such as `/faq/fr`, redirect to `/fr/faq`.
