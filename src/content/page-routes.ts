import { readFile, rm, writeFile } from "node:fs/promises";
import { localPath } from "../lib/locale";
import { detailRoutes } from "./detail-routes";
import { createSiteContent, type ContentEnvironment } from "./source";
import type { StagingSnapshot } from "./staging";

type LinkingPage = { path: string; title: string };
type StaticRoute = {
  path: string;
  title: string;
  description: string;
  /** Staff unpublished it, so it isn't part of the website. */
  offline?: true;
  /** The pages that link to it, at most `maxLinkingPages` of all `linkCount`. */
  linkedFrom?: LinkingPage[];
  linkCount?: number;
  /** Whether the header or footer links to it. */
  inMenu?: true;
};

const maxLinkingPages = 20;
const maxManifestBytes = 256 * 1024;

const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
const decode = (text: string) => text.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, name: string) =>
  entities[name] ?? (name[0] !== "#" ? entity : String.fromCodePoint(/^#x/i.test(name) ? parseInt(name.slice(2), 16) : Number(name.slice(1)))));

/** The website's own paths that a piece of a page links to. */
function linksIn(html: string, origin: string): Set<string> {
  const paths = [...html.matchAll(/<a\b[^>]*?\shref="([^"]+)"/g)].flatMap(([, href]) => {
    const url = URL.parse(decode(href!), origin);
    return url?.origin === origin ? [url.pathname.replace(/(.)\/+$/, "$1")] : [];
  });
  return new Set(paths);
}

/** "About" from "About · Studio". */
function pageName(head: string, titleTemplate: string) {
  const title = decode(/<title>([^<]*)<\/title>/.exec(head)?.[1] ?? "");
  const [before, after] = titleTemplate.split("%s");
  return before !== undefined && after !== undefined && title.length > before.length + after.length && title.startsWith(before) && title.endsWith(after)
    ? title.slice(before.length, title.length - after.length) : title;
}

/** Pages from this website's code that staff took off it, from the same settings its pages are built from. */
export async function offlinePaths(env: ContentEnvironment, staging?: StagingSnapshot): Promise<Set<string>> {
  const rows = staging ? staging.collections["page-settings"] ?? [] : await createSiteContent(env).listRecords("page-settings");
  // A website always has a home page.
  return new Set(rows.filter(({ values }) => values.offline === true && values.pagePath !== "/").map(({ values }) => String(values.pagePath)));
}

/** Every page is built, so that its settings can still be found and previewed. The ones that are off don't get deployed. */
export async function removeOfflinePages(dir: URL, offline: ReadonlySet<string>, languages: readonly string[]) {
  for (const path of offline) {
    if (!/^\/[\w-]+(?:\/[\w-]+)*$/.test(path)) continue;
    for (const language of ["", ...languages]) {
      // Only this page. The folder can hold others, such as the articles under /blog.
      await rm(new URL(`.${localPath(path, language, languages)}/index.html`, dir), { force: true });
    }
  }
}

/**
 * The pages in this website's code, for Pages in Source, with what links to
 * each of them. The build's page list excludes disabled features, and the
 * layout marks only staticPageMeta pages.
 */
export async function writePageRoutes(
  dir: URL, pages: readonly { pathname: string }[], env: ContentEnvironment, canonicalOrigin?: string, offline: ReadonlySet<string> = new Set()
) {
  const source = env.CONTENT_SOURCE || "mock";
  const site = `${env.PUBLIC_WORKSPACE?.trim() || "default"}/${env.PUBLIC_SITE?.trim() || "main"}`;
  const origin = new URL(canonicalOrigin ?? "http://website.invalid").origin;
  const routes: StaticRoute[] = [];
  const seen = new Set<string>();
  const linked = new Map<string, LinkingPage[]>();
  const inMenu = new Set<string>();
  const online: { path: string; head: string; links: Set<string> }[] = [];
  let titleTemplate = "";
  for (const { pathname } of pages) {
    const path = "/" + pathname.replace(/^\/|\/$/g, "");
    if (path.length > 512) continue;
    const index = path === "/" ? "index.html" : `${path.slice(1)}/index.html`;
    const html = await readFile(new URL(index, dir), "utf8").catch((error) => {
      // Special Astro routes such as 404.html have no directory index.
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!html) continue;
    // Read just the head. Never interpret page content or links as route declarations.
    const head = html.split("</head>", 1)[0]!;
    const main = /<main\b[\s\S]*<\/main>/.exec(html)?.[0] ?? "";
    if (main && !offline.has(path)) {
      online.push({ path, head, links: linksIn(main, origin) });
      for (const link of linksIn(html.replace(main, ""), origin)) {
        // The language switcher links each page to itself.
        if (link !== path) inMenu.add(link);
      }
    }
    if (path !== "/" && !/^\/[\w-]+(?:\/[\w-]+)*$/.test(path)) continue;
    const marker = /<meta\b[^>]*\sdata-page-defaults="([\w-]+)"/.exec(head)?.[1];
    if (!marker) continue;
    const defaults = JSON.parse(Buffer.from(marker, "base64url").toString("utf8")) as StaticRoute & { titleTemplate: string };
    if (defaults.path !== path) continue;
    if (seen.has(path.toLowerCase())) throw new Error(`Duplicate page settings route: ${path}`);
    seen.add(path.toLowerCase());
    titleTemplate = defaults.titleTemplate;
    routes.push({ path, title: defaults.title, description: defaults.description, ...(offline.has(path) && { offline: true as const }) });
  }
  for (const { path, head, links } of online) {
    const page = { path, title: pageName(head, titleTemplate) };
    for (const link of links) {
      if (link === path || !seen.has(link.toLowerCase())) continue;
      const from = linked.get(link);
      if (from) from.push(page);
      else linked.set(link, [page]);
    }
  }
  routes.sort((a, b) => a.path.localeCompare(b.path));
  const manifest = (most: number) => JSON.stringify({
    version: 1, site, source, builtAt: new Date().toISOString(), canonicalOrigin, titleTemplate, detailRoutes: Object.fromEntries(detailRoutes),
    routes: routes.map((route) => {
      const from = linked.get(route.path) ?? [];
      return { ...route, ...(from.length && { linkCount: from.length, ...(most && { linkedFrom: from.slice(0, most) }) }), ...(inMenu.has(route.path) && { inMenu: true }) };
    })
  }) + "\n";
  // Naming the pages that link here is a help, so on a very large website it makes room for the pages themselves.
  const fitting = [maxLinkingPages, 3, 0].map(manifest).find((text) => Buffer.byteLength(text) <= maxManifestBytes);
  if (routes.length > 4096 || !fitting) throw new Error("Page settings exceed the route manifest limit.");
  await writeFile(new URL("three-acts-pages.json", dir), fitting, "utf8");
}
