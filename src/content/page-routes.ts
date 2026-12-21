import { open, writeFile } from "node:fs/promises";
import type { ContentEnvironment } from "./source";

type StaticRoute = { path: string; title: string; description: string };

/** The build's page list excludes disabled features. The layout marks only staticPageMeta pages. */
export async function writePageRoutes(dir: URL, pages: readonly { pathname: string }[], env: ContentEnvironment, canonicalOrigin?: string) {
  const source = env.CONTENT_SOURCE || "mock";
  const site = `${env.PUBLIC_WORKSPACE?.trim() || "default"}/${env.PUBLIC_SITE?.trim() || "main"}`;
  const routes: StaticRoute[] = [];
  const seen = new Set<string>();
  let titleTemplate = "";
  // Read just the start of each head. Never interpret page content or links as route declarations.
  const prefix = Buffer.alloc(32 * 1024);
  for (const { pathname } of pages) {
    const path = "/" + pathname.replace(/^\/|\/$/g, "");
    if (path.length > 512 || (path !== "/" && !/^\/[\w-]+(?:\/[\w-]+)*$/.test(path))) continue;
    const index = path === "/" ? "index.html" : `${path.slice(1)}/index.html`;
    const file = await open(new URL(index, dir), "r").catch((error) => {
      // Special Astro routes such as 404.html have no directory index.
      if (error.code !== "ENOENT") throw error;
      return null;
    });
    if (!file) continue;
    const { bytesRead } = await file.read(prefix).finally(() => file.close());
    const head = prefix.toString("utf8", 0, bytesRead).split("</head>", 1)[0]!;
    const marker = /<meta\b[^>]*\sdata-page-defaults="([\w-]+)"/.exec(head)?.[1];
    if (!marker) continue;
    const defaults = JSON.parse(Buffer.from(marker, "base64url").toString("utf8")) as StaticRoute & { titleTemplate: string };
    if (defaults.path !== path) continue;
    if (seen.has(path.toLowerCase())) throw new Error(`Duplicate page settings route: ${path}`);
    seen.add(path.toLowerCase());
    titleTemplate = defaults.titleTemplate;
    routes.push({ path, title: defaults.title, description: defaults.description });
  }
  routes.sort((a, b) => a.path.localeCompare(b.path));
  const manifest = JSON.stringify({ version: 1, site, source, builtAt: new Date().toISOString(), canonicalOrigin, titleTemplate, routes }) + "\n";
  if (routes.length > 4096 || Buffer.byteLength(manifest) > 256 * 1024) throw new Error("Page settings exceed the route manifest limit.");
  await writeFile(new URL("three-acts-pages.json", dir), manifest, "utf8");
}
