import { cp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import type { RedirectRule } from "@three-acts/sdk/content";
import type { ProxyOptions } from "vite";
import { languageFolder, localPath, pagePathname } from "../lib/locale";
import { isSiteLinkEnabled, type siteCapabilities } from "../site-capabilities";
import { warnContent } from "./routable";

type Destination = { status: RedirectRule["statusCode"]; destination: string };
type Has = { type: "header" | "query"; key: string; value: string }[];
type Route = { src: string; caseSensitive: true; methods: string[]; has?: Has } & (
  | { status: number; headers: { Location: string } }
  | { dest: string }
);
type CountryRoute = { src: string; has: Has; headers: { "Set-Cookie": string }; continue: true };

const reserved = /^\/(?:api|_astro|_vercel|index\.html$|\.well-known|robots\.txt|llms\.txt|sitemap\.xml|three-acts-(?:(?:publication|staging|pages)\.json|thumbnail\.jpg))(?:\/|$)/i;
const urlPath = (path: string) => path.replace(/\/+$/, "") || "/";

// Only filenames have a generated index.html suffix. A route such as
// /blog/index can be an article's literal slug, distinct from /blog.
function pageForFile(file: string) {
  return file.replace(/(?:\/index)?\.html$/, "") || "/";
}

const cleanAliases = [
  /^\/(?:([\w.~-]+(?:\/[\w.~-]+)*)\/)?index(?:\.html)?\/?$/,
  /^\/([\w.~-]+(?:\/[\w.~-]+)*)\.html\/?$/
];

function cleanAlias(path: string) {
  for (const pattern of cleanAliases) {
    const match = pattern.exec(path);
    if (match) return "/" + (match[1] ?? "");
  }
}

// What part of an old address may hold once decoded. The API saves nothing else.
const pathPart = /^(?!\.\.?$)(?:[\w .~!$&'()+,;=@%[\]{}-]|[^\p{ASCII}\p{C}\p{Z}\uFFFD]|\p{Join_Control})+$/u;
const queryPart = /^[^\p{C}\\\uFFFD]+$/u;

/** A path with its percent codes read, so every spelling of an address is one key, with accents composed as built pages have them. Nothing when they hide a slash or aren't text. */
function readable(path: string) {
  try {
    const parts = path.split("/").map(decodeURIComponent);
    return parts.some((part) => /[/\\?]/.test(part)) ? undefined : parts.join("/").normalize("NFC");
  } catch {
    return undefined;
  }
}

/** An old address as this file's keys write it: a readable path, then the query it needs, if any. */
function redirectSource(sourcePath: string) {
  const [path, query, more] = sourcePath.split("?");
  const source = readable("/" + path.replace(/^\/|\/$/g, ""));
  if (!source || more !== undefined || reserved.test(source) || (source !== "/" && !source.slice(1).split("/").every((part) => pathPart.test(part)))) return;
  if (query === undefined) return source === "/" ? undefined : { path: source, key: source };
  const params = [...new URLSearchParams(query)];
  if (!params.length || params.length > 16 || new Set(params.map(([key]) => key)).size < params.length || !params.flat().every((part) => queryPart.test(part))) return;
  return { path: source, key: `${source}?${new URLSearchParams(params)}` };
}

/** Match literal URLs only. A CMS value must never act as a host regex, header or capture-group template. */
export function siteRedirects(rules: RedirectRule[], site: string, capabilities: typeof siteCapabilities, built?: Set<string>) {
  const { origin, host } = new URL(site);
  const redirects = new Map<string, Destination>();
  const links = new Map<string, string>();
  // Every page an address may lead to, whatever its query.
  const steps = new Map<string, Set<string>>();
  for (const { sourcePath, targetUrl, statusCode } of rules) {
    if (![301, 302, 307, 308].includes(statusCode) || typeof sourcePath !== "string" || typeof targetUrl !== "string") continue;
    const source = redirectSource(sourcePath);
    if (!source || built?.has(source.key) || redirects.has(source.key) || !isSiteLinkEnabled(source.path, capabilities)) continue;
    if (!/^(?:\/(?!\/)|https?:\/\/[^/])/i.test(targetUrl) || /[\s\\$]|%0[ad]/i.test(targetUrl)) continue;
    // Built pages have composed accents.
    const target = URL.parse(targetUrl.startsWith("/") ? targetUrl.normalize("NFC") : targetUrl, origin);
    if (!target || target.username || target.password) continue;
    // HTTP links to the HTTPS host still return to this deployment.
    if (target.host === host) {
      if (target.pathname.startsWith("//") || !isSiteLinkEnabled(target.pathname, capabilities)) continue;
      const next = urlPath(readable(target.pathname) ?? target.pathname);
      links.set(source.key, next);
      steps.set(source.path, (steps.get(source.path) ?? new Set()).add(next));
    }
    redirects.set(source.key, { status: statusCode, destination: targetUrl.startsWith("/") ? target.href.slice(origin.length) : target.href });
  }

  // Chained slug changes can legitimately target another old URL. Keep the
  // chain only if it terminates at a generated file or an external URL.
  const resolved = new Map<string, boolean>();
  for (const source of links.keys()) {
    const seen = new Set<string>();
    let path = source;
    while (!seen.has(path) && !resolved.has(path) && !built?.has(path)) {
      // An exact rule wins over generic aliases. Otherwise a clean-URL
      // alias might return to the source, causing a browser loop.
      const next = redirects.has(path) ? links.get(path) : cleanAlias(path);
      if (!next) break;
      seen.add(path);
      path = next;
    }
    const valid = resolved.get(path) ?? (!seen.has(path) && (!built || built.has(path) || redirects.has(path)));
    for (const entry of seen) resolved.set(entry, valid);
  }
  for (const [source, valid] of resolved) if (!valid) redirects.delete(source);
  // Vercel carries the query along, so a rule with one must never lead back to its own path.
  for (const [source, next] of links) {
    const [path, query] = source.split("?");
    if (query === undefined) continue;
    const reached = new Set([next]);
    for (const page of reached) for (const step of [...(steps.get(page) ?? []), cleanAlias(page)]) if (step) reached.add(step);
    if (reached.has(path) && redirects.delete(source)) warnContent(`The redirect from ${source} is left out, because it would lead back to itself.`);
  }
  return redirects;
}

function standardOutput(dir: URL) {
  return dir.pathname.endsWith("/dist/") && !relative(process.cwd(), fileURLToPath(dir)).startsWith("..");
}

/**
 * Tells `visitor-language.js` which country a visitor is in, for the countries
 * a language rule names. Vercel knows it, and a static page can only read it
 * from a cookie, so the page carries one that lasts just long enough.
 */
export function countryRoutes(countries: readonly string[]): CountryRoute[] {
  return [...new Set(countries)].map((country) => ({
    src: "^/(?!(?:api|_astro|_vercel)/).*$",
    has: [{ type: "header", key: "x-vercel-ip-country", value: country }],
    headers: { "Set-Cookie": `three-acts-country=${country}; Path=/; Max-Age=60; SameSite=Lax; Secure` },
    continue: true
  }));
}

/** An address with readable letters, for Astro's development server, which encodes it again. Some addresses have codes that aren't text. */
export function readableUrl(url: string) {
  try { return decodeURI(url); } catch { return url; }
}

const read = { caseSensitive: true as const, methods: ["GET", "HEAD"] };
const escape = (path: string) => path.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
/** A regular expression for each way a browser may write this text: `é`, `%C3%A9` or `%c3%a9`. */
const written = (text: string) => text.replace(/[^\w./-]/gu, (char) => {
  // An accent may also be written as a character of its own.
  const apart = char.normalize("NFD");
  const codes = (/\p{M}/u.test(apart) && apart !== char ? [char, apart] : [char]).map((form) => form.replace(/\W/gu, (letter) => [...new TextEncoder().encode(letter)]
    .map((byte) => "%" + byte.toString(16).padStart(2, "0").replace(/[a-f]/g, (digit) => `[${digit.toUpperCase()}${digit}]`)).join("")));
  // A lone % only. In front of a code it belongs to another letter, whose page may exist.
  return `(?:${char === "%" ? "%(?![\\dA-Fa-f]{2})" : escape(char)}|${codes.join("|")})`;
}).replace(/\./g, "\\.");
const literal = (path: string, folders = "") => `^${folders}${path === "/" ? "" : written(path)}/?$`;

/**
 * One route for a redirect that every language has. Vercel allows 2,048 in a
 * deployment, which a few hundred redirects would pass on a website with several languages.
 */
function redirectRoutes(redirects: Iterable<[string, Destination]>, languages: readonly string[]): Route[] {
  const groups = new Map<string, { folders: string[]; source: string; status: number; destination: string }>();
  for (const [source, { status, destination }] of redirects) {
    const language = languages.find((other) => pagePathname(source, other) !== source) ?? "";
    // The page it leads to in any language, or an address that all of them share. A home page has no path to put a language before.
    const page = pagePathname(destination, language);
    const localized = languages.length > 0 && languageFolder(language) + page === destination && localPath(page, languages[0]) !== page && !/^\/(?:[?#]|$)/.test(page);
    const rule = { source: pagePathname(source, language), status, destination: localized ? `$1${page}` : destination };
    const group = groups.get(JSON.stringify(rule));
    if (group) group.folders.push(languageFolder(language));
    else groups.set(JSON.stringify(rule), { ...rule, folders: [languageFolder(language)] });
  }
  return [...groups.values()].flatMap(({ folders, source, status, destination }): Route[] => {
    const [path, query] = source.split("?");
    const has = [...new URLSearchParams(query)].map(([key, value]) => ({ type: "query" as const, key, value: `^${written(value).replaceAll("(?: |", "(?: |\\+|")}$` }));
    const src = literal(path, languages.length ? `(${folders.map(escape).join("|")})` : "");
    // Vercel refuses a longer pattern, and with it the deployment.
    if ([src, ...has.map(({ value }) => value)].some((pattern) => pattern.length > 4096)) {
      warnContent(`The redirect from ${source} is left out, because its address is too long.`);
      return [];
    }
    return [{ ...read, src, ...(has.length && { has }), status, headers: { Location: destination } }];
    // The first route that fits answers, so those that ask for more come first.
  }).sort((a, b) => (b.has?.length ?? 0) - (a.has?.length ?? 0));
}

/** Astro emits HTML meta refreshes for static redirects. Vercel reads status and Location from the Build Output API instead. */
export async function writeRedirectOutput(
  dir: URL, rules: RedirectRule[], site: string, capabilities: typeof siteCapabilities,
  { moves = [], languages = [], countries = [] }: {
    moves?: readonly Pick<RedirectRule, "sourcePath" | "targetUrl">[]; languages?: readonly string[]; countries?: readonly string[];
  } = {}
) {
  // Only package the standard dist layout. A custom --outDir must never
  // overwrite another checkout's deployment output.
  if (!standardOutput(dir)) return;
  const directory = fileURLToPath(dir);
  const output = new URL("../.vercel/output/", dir);
  const files = await readdir(dir, { recursive: true, withFileTypes: true });
  const built = new Set<string>();
  const overrides: Record<string, { path: string }> = {};
  // These are verified article aliases. Their generated meta-refresh files
  // would otherwise make them look like pages that own their current path.
  const routes = redirectRoutes(moves.map(({ sourcePath, targetUrl }) => [sourcePath, { status: 301, destination: encodeURI(targetUrl) }]), languages);
  for (const file of files) {
    if (!file.isFile()) continue;
    const key = relative(directory, join(file.parentPath, file.name)).split(sep).join("/");
    const path = pageForFile("/" + key);
    built.add(path);
    // Without project-wide cleanUrls, Vercel uses the original 404.html
    // as the error page. Leave that fallback address intact.
    if (key.endsWith(".html") && key !== "404.html") {
      const served = key.slice(0, -5);
      overrides[key] = { path: served };
      if (cleanAlias(path)) routes.push({ ...read, src: literal(path), dest: "/" + served });
    }
  }
  routes.push(...redirectRoutes(siteRedirects(rules, site, capabilities, built), languages));
  // Project-level cleanUrls would run before the exact CMS routes.
  for (const alias of cleanAliases) {
    routes.push({ ...read, src: alias.source, status: 308, headers: { Location: "/$1" } });
  }
  await mkdir(output, { recursive: true });
  const assets = new URL("static/", output);
  await rm(assets, { recursive: true, force: true });
  await cp(dir, assets, { recursive: true });
  await writeFile(new URL("config.json", output), JSON.stringify({ version: 3, routes: [...countryRoutes(countries), ...routes], overrides }) + "\n");
}

/** Astro preview serves dist alone. Vite's local bypass lets it exercise the same routes as the deployed snapshot. */
export async function previewProxy(dir: URL): Promise<Record<string, ProxyOptions>> {
  if (!standardOutput(dir)) return {};
  // Building a single language writes no deployment output.
  const config = await readFile(new URL("../.vercel/output/config.json", dir), "utf8").catch(() => '{"routes":[]}');
  const { routes }: { routes: (Route | CountryRoute)[] } = JSON.parse(config);
  const redirects = routes.filter((route): route is Route => "methods" in route && route.methods.includes("GET"))
    .map(route => ({ ...route, pattern: new RegExp(route.src) }));
  return {
    "^/": {
      bypass(request, response) {
        const url = request.url ?? "/";
        const [path, query] = url.split("?");
        const params = new URLSearchParams(query);
        const redirect = redirects.find(r => r.pattern.test(path) && (r.has ?? []).every(({ key, value }) => new RegExp(value).test(params.get(key) ?? "")));
        if (!redirect || !response || (request.method !== "GET" && request.method !== "HEAD")) return url;
        if ("dest" in redirect) return redirect.dest + ".html";
        response.writeHead(redirect.status, { Location: path.replace(redirect.pattern, redirect.headers.Location) }).end();
        return url;
      }
    }
  };
}
