/**
 * The website's other languages. Each is a build of its own, served from its
 * own folder, so one build only ever renders one language. See docs/languages.md.
 */

/** The language of this build, or "" for the website's default one. */
export const siteLanguage: string = import.meta.env?.SITE_LANGUAGE ?? "";
const siteLanguages: readonly string[] = (import.meta.env?.SITE_LANGUAGES ?? "").split(" ");

/** Where a language lives: `/fr`, or nothing for the default language. */
export const languageFolder = (language: string) => language && `/${language.toLowerCase()}`;

// Files and the API have one address for every language.
const shared = /^\/(?:\/|(?:api|_astro)(?:\/|$))|\.(?:avif|csv|docx?|gif|ico|jpe?g|json|mp[34]|pdf|png|pptx?|svg|txt|webm|webp|xlsx?|xml|zip)(?:[?#]|$)/i;

/** The address of one of the site's pages in a language. Other addresses, and paths that name one of the site's `languages`, stay as they are. */
export function localPath(path: string, language = siteLanguage, languages = siteLanguages): string {
  const folder = languageFolder(language);
  if (!folder || !path.startsWith("/") || shared.test(path) || [language, ...languages].some((named) => pagePathname(path, named) !== path)) return path;
  return folder + path.replace(/^\/(?=[?#]|$)/, "");
}

/** The page an address leads to, without its language. The inverse of `localPath`. */
export function pagePathname(path: string, language = siteLanguage): string {
  const folder = languageFolder(language);
  if (!folder || !path.startsWith(folder) || /^[^/?#]/.test(path.slice(folder.length))) return path;
  const page = path.slice(folder.length);
  return page.startsWith("/") ? page : `/${page}`;
}

/** What `aria-current` says on a menu link: "page" on that page, "true" on the pages under it. Both without a language. */
export function currentPage(href: string, path: string): "page" | "true" | undefined {
  return path === href ? "page" : path.startsWith(`${href}/`) ? "true" : undefined;
}

/**
 * Anything that differs by language: words, a number, a component or a class.
 * `byLanguage({ fr: "Nous contacter" }, "Contact us")`
 */
export function byLanguage<T>(values: Readonly<Record<string, T>>, original: T): T {
  return Object.hasOwn(values, siteLanguage) ? values[siteLanguage] : original;
}

/** A language's name in itself, such as "Français". The region is added only to tell two of the `offered` ones apart. */
export function languageName(tag: string, offered: readonly string[] = [], inLanguage = tag): string {
  const { language } = new Intl.Locale(tag);
  const alone = offered.filter((other) => new Intl.Locale(other).language === language).length < 2;
  const name = new Intl.DisplayNames(inLanguage, { type: "language", languageDisplay: "standard" }).of(alone ? language : tag) ?? tag;
  return name.charAt(0).toLocaleUpperCase(inLanguage) + name.slice(1);
}

/** Which way a language is written: Arabic, Hebrew, Persian and Urdu run right to left. */
export function textDirection(tag: string): "ltr" | "rtl" {
  // Not in TypeScript's own types yet.
  const locale = new Intl.Locale(tag) as Intl.Locale & { getTextInfo(): { direction: "ltr" | "rtl" } };
  return locale.getTextInfo().direction;
}

/** The languages most of a page's items can be read in. A page that lists content has been translated once they are. */
export function mostLanguages(items: readonly { languages?: readonly string[] }[]): string[] {
  const counts = new Map<string, number>();
  for (const language of items.flatMap((item) => item.languages ?? [])) counts.set(language, (counts.get(language) ?? 0) + 1);
  return [...counts].filter(([, count]) => count > items.length / 2).map(([language]) => language);
}
