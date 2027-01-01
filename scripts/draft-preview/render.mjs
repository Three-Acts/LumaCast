import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { init as initModuleLexer, parse as parseModule } from "es-module-lexer";
import islandScript from "@astrojs/runtime/_internal/server/astro-island.prebuilt.js";
import idleDirective from "@astrojs/runtime/client/idle.prebuilt.js";
import loadDirective from "@astrojs/runtime/client/load.prebuilt.js";
import mediaDirective from "@astrojs/runtime/client/media.prebuilt.js";
import onlyDirective from "@astrojs/runtime/client/only.prebuilt.js";
import visibleDirective from "@astrojs/runtime/client/visible.prebuilt.js";
import { sortTestimonials, toSiteSettings, toTestimonial } from "@three-acts/sdk/content";
import { detailRoutes } from "../../src/content/detail-routes.ts";
import { localPath, pagePathname } from "../../src/lib/locale.ts";
import { FAQ_TOPICS } from "../../src/views/faq/topics.ts";
import { pickFeaturedTestimonials } from "../../src/views/home/select.ts";

export const website = fileURLToPath(new URL("../../", import.meta.url));
const run = promisify(execFile);
const maxRuntimeModules = 160;
const maxRuntimeBase64Bytes = Math.floor(1.4 * 1024 * 1024);
const maxRuntimeScripts = 8;
const maxRuntimeScriptLength = 32_768;
const moduleKeyPattern = /^\/_astro\/(?:[\w-]+\/)*[\w.-]+\.m?js$/;
const runtimeScripts = [loadDirective, idleDirective, mediaDirective, onlyDirective, visibleDirective, islandScript];

await initModuleLexer();

// Match the API's safe preview segments, including dotted release names,
// while excluding hidden paths and dot-segment traversal.
function pageSegment(value) {
  return typeof value === "string" && /^[\w~-][\w.~-]{0,254}$/.test(value);
}

function pagePath(value) {
  if (value === "/") return "/";
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 512) return null;
  const path = value.replace(/\/$/, "");
  return path.slice(1).split("/").every(pageSegment) ? path : null;
}

// Omit both sides of a collision, even on case-insensitive filesystems. Choosing
// the first row could show a different editor's draft under the selected URL.
function uniqueRoutes(rows, route) {
  const candidates = new Map();
  for (const row of rows) {
    const path = route(row.values);
    if (!path) continue;
    const key = path.toLowerCase();
    candidates.set(key, candidates.has(key) ? null : row);
  }
  return [...candidates.values()].filter(Boolean);
}

function routedCollections(collections) {
  const result = { ...collections };
  for (const id of detailRoutes.keys()) {
    if (!Object.hasOwn(collections, id)) continue;
    result[id] = uniqueRoutes(collections[id], ({ slug }) => pageSegment(slug) ? slug : null);
  }
  if (collections["page-settings"]) {
    result["page-settings"] = uniqueRoutes(collections["page-settings"], values => pagePath(values.pagePath))
      .map(row => ({ ...row, values: { ...row.values, pagePath: pagePath(row.values.pagePath) } }));
  }
  return result;
}

// Only the website knows which template and record own a generated route.
// Source gets the name and status from the API's same, permission-filtered
// snapshot. Listing pages (e.g. Journal) keep their own page settings.
function pageRecords(paths, collections, settingsPages) {
  const generated = new Set(paths);
  const records = [];
  for (const [collectionId, prefix] of detailRoutes) {
    for (const row of collections[collectionId] ?? []) {
      const path = prefix + row.values.slug;
      if (generated.delete(path)) records.push({ path, collectionId, recordId: row.id });
    }
  }
  for (const row of collections["page-settings"] ?? []) {
    const path = row.values.pagePath;
    if (settingsPages.has(path) && generated.has(path)) {
      records.push({ path, collectionId: "page-settings", recordId: row.id });
    }
  }
  return records;
}

function selectedPage({ path, target, collections: original }, collections, settingsPages) {
  if (path !== undefined) return pagePath(path);
  if (!target) return "/";
  const { collectionId, recordId } = target;
  const rows = collections[collectionId];
  if (!Array.isArray(original[collectionId]) || !original[collectionId].some(row => row.id === recordId)) return null;
  const values = rows.find(row => row.id === recordId)?.values;
  // Invalid or ambiguous slugs are excluded from routed collections. Never
  // guess a detail page or open a different record that shares the slug.
  if (!values) return collectionId === "page-settings" ? null : "/";
  if (collectionId === "page-settings") {
    // During preflight this is only a candidate. After the build require its
    // exact owner in the local manifest and a generated HTML file.
    return !settingsPages || settingsPages.has(values.pagePath) ? values.pagePath : null;
  }
  if (collectionId === "custom-pages") {
    return ["download", "whats-new", "terms", "privacy", "security", "docs"].includes(values.slug) ? "/" + values.slug : "/";
  }
  if (collectionId === "custom-modes" || collectionId === "custom-links") return "/";
  if (collectionId === "custom-releases") return "/whats-new";
  if (collectionId === "custom-downloads") return "/download";
  if (collectionId === "site-settings") return rows[0]?.id === recordId ? "/" : null;
  if (collectionId === "faqs") return FAQ_TOPICS.some(topic => topic.value === values.topic) ? "/faq" : "/";
  if (collectionId === "testimonials") {
    // Match about.astro's actual selection rather than previewing an unrelated quote.
    const shown = pickFeaturedTestimonials(sortTestimonials(rows.map(toTestimonial)), 3, 4);
    return shown.some(item => item.id === recordId) ? "/about" : "/";
  }
  const prefix = detailRoutes.get(collectionId);
  return prefix ? prefix + values.slug : "/";
}

function siteLanguages({ collections }) {
  const [settings] = collections["site-settings"] ?? [];
  return settings ? toSiteSettings(settings).languages : [];
}

// An address names its own language. A record opens in the one Source asked for.
function previewLanguage(input, languages = siteLanguages(input)) {
  const { path, locale } = input;
  return languages.find((language) => path === undefined ? language === locale : pagePathname(path, language) !== path) ?? "";
}

export function pageFor(input, settingsPages = new Set()) {
  return selectedPage(input, routedCollections(input.collections), settingsPages);
}

async function generatedPages(output) {
  const entries = await readdir(output, { recursive: true, withFileTypes: true });
  const pages = new Map();
  for (const entry of entries) {
    if (entry.name !== "index.html" || !entry.isFile()) continue;
    const path = entry.parentPath.slice(output.length).replaceAll("\\", "/") || "/";
    if (!pagePath(path)) continue;
    pages.set(path, join(entry.parentPath, entry.name));
  }
  return pages;
}

/** Discover settings in the same private build as the document. Never read a
 * production manifest, which may have a different set of routes or features. */
export async function previewIndex(output, config, input, capturePages) {
  const pages = await generatedPages(output);
  const manifest = join(output, "three-acts-pages.json");
  if ((await stat(manifest)).size > 256 * 1024) throw new Error("Preview page index exceeds the route limit.");
  const { version, source, site, routes } = JSON.parse(await readFile(manifest, "utf8"));
  if (version !== 1 || source !== "draft" || site !== config.workspace + "/" + config.site ||
      !Array.isArray(routes) || routes.length > 4096) throw new Error("Invalid preview page index.");
  const settings = new Set();
  for (const route of routes) {
    if (!pagePath(route?.path) || settings.has(route.path)) throw new Error("Invalid preview page route.");
    settings.add(route.path);
  }
  const paths = [...pages.keys()].sort();
  const collections = routedCollections(input.collections);
  const records = pageRecords(paths, collections, settings);
  const owners = new Set(records.filter(record => record.collectionId === "page-settings").map(record => record.path));
  const requested = selectedPage(input, collections, owners);
  if (!requested) return null;
  const landingOnItem = input.path === undefined && input.target && input.target.collectionId !== "page-settings";
  const path = landingOnItem && !pages.has(requested) ? "/" : requested;
  if (!pages.has(path)) return null;
  await capturePages?.(pages);
  return { file: pages.get(path), path, paths, pageRecords: records };
}

function validModuleKey(key) {
  return key.length <= 256 && moduleKeyPattern.test(key) && !key.includes("..");
}

/** Replace only lexed static and literal dynamic relative module specifiers. */
export function rewriteRelativeImports(source, sourceKey, moduleKeys) {
  if (!validModuleKey(sourceKey)) throw new Error("Invalid preview module path.");
  const sourcePath = sourceKey.slice("/_astro/".length);
  const [imports] = parseModule(source);
  const replacements = [];
  for (const item of imports) {
    if ((item.type !== "static" && item.type !== "reexport-star" && item.type !== "dynamic") ||
        typeof item.specifier !== "string" || item.type === "dynamic" && item.glob) continue;
    if (!item.specifier.startsWith("./") && !item.specifier.startsWith("../")) continue;
    const targetPath = posix.normalize(posix.join(posix.dirname(sourcePath), item.specifier));
    const targetKey = `/_astro/${targetPath}`;
    if (!validModuleKey(targetKey) || !moduleKeys.has(targetKey)) {
      throw new Error("Preview module has an unsupported relative import.");
    }
    const alias = `acts-preview:${targetPath}`;
    replacements.push({ start: item.start, end: item.end, value: item.type === "dynamic" ? JSON.stringify(alias) : alias });
  }
  let rewritten = source;
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    rewritten = rewritten.slice(0, replacement.start) + replacement.value + rewritten.slice(replacement.end);
  }
  return rewritten;
}

async function collectRuntimeModules(output) {
  const root = join(output, "_astro");
  const files = [];
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile() && /\.m?js$/.test(entry.name)) files.push(path);
    }
  }
  try {
    await visit(root);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  if (files.length > maxRuntimeModules) throw new Error("Preview has too many JavaScript modules.");

  const originals = new Map();
  for (const file of files) {
    const relative = posix.join(...file.slice(root.length + 1).split(/[\\/]/));
    const key = `/_astro/${relative}`;
    if (!validModuleKey(key)) throw new Error("Preview contains an unsupported JavaScript path.");
    originals.set(key, await readFile(file, "utf8"));
  }
  const keys = new Set(originals.keys());
  const modules = {};
  let totalBase64Bytes = 0;
  for (const [key, source] of originals) {
    const value = Buffer.from(rewriteRelativeImports(source, key, keys), "utf8").toString("base64");
    totalBase64Bytes += value.length;
    if (totalBase64Bytes > maxRuntimeBase64Bytes) throw new Error("Preview JavaScript exceeds the size limit.");
    modules[key] = value;
  }
  return modules;
}

// Local Source previews can follow links without rebuilding the entire site.
// The server owns just one bounded, short-lived in-memory snapshot. Match the
// complete input except the route, and always rebuild on open or refresh.
export function navigationRenderer() {
  let cached;
  let expiry;
  return async (input, config, signal) => {
    const { path, navigation, ...snapshot } = input;
    const key = createHash("sha256").update(JSON.stringify({ ...snapshot, locale: previewLanguage(input) })).digest("hex");
    if (navigation === true && cached?.key === key && cached.docs.has(path)) {
      return { ...cached.page, path, html: cached.docs.get(path) };
    }
    clearTimeout(expiry);
    cached = undefined;
    const docs = new Map();
    const page = await render(input, config, signal, async (pages) => {
      let remaining = 24 * 1024 * 1024;
      for (const [route, file] of pages) {
        signal?.throwIfAborted();
        const size = (await stat(file)).size;
        if (size > 2 * 1024 * 1024 || size > remaining) continue;
        remaining -= size;
        docs.set(route, await readFile(file, "utf8"));
      }
    });
    if (page) {
      cached = { key, docs, page };
      expiry = setTimeout(() => { cached = undefined; }, 120_000).unref();
    }
    return page;
  };
}

// Each render works in a private copy of the site that holds unpublished
// content. Its name carries the renderer's process ID, so a later start can
// tell an abandoned copy from one that is still in use.
const renderPrefix = "three-acts-render-";
const activeRenders = new Set();

function running(pid) {
  if (!(pid > 0)) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
}

async function abandoned(directory, name) {
  const [, owner] = /^three-acts-render-(\d+)-[A-Za-z0-9]{6}$/.exec(name) ?? [];
  const path = join(directory, name);
  const info = await lstat(path);
  if (!info.isDirectory() || activeRenders.has(path) || process.getuid && info.uid !== process.getuid()) return false;
  if (owner) {
    // A killed renderer can leave its Astro build running for a few seconds.
    const builder = await readFile(join(path, ".builder-pid"), "utf8").catch(() => "");
    return (Number(owner) === process.pid || !running(Number(owner))) && !running(Number(builder));
  }
  // Copies from before names carried an ID. No render lasts an hour.
  return /^three-acts-render-[A-Za-z0-9]{6}$/.test(name) && Date.now() - info.mtimeMs > 3_600_000 &&
    Boolean(await stat(join(path, ".draft-content.json")).catch(() => null));
}

/** Remove copies left behind by a renderer that was killed mid-build. */
export async function sweepRenders(directory = tmpdir()) {
  for (const name of await readdir(directory)) {
    if (!name.startsWith(renderPrefix)) continue;
    const path = join(directory, name);
    try {
      if (await abandoned(directory, name)) await rm(path, { recursive: true, force: true });
    } catch {
      // Another process removed it, or it cannot be read. Leave it.
    }
  }
}

/** A fresh build also resets the SDK and loader caches and discovers new slugs. */
export async function render(request, config, signal, capturePages) {
  const languages = siteLanguages(request);
  const language = previewLanguage(request, languages);
  // Everything below works with a page's own address. Only the result carries its language.
  const address = (page) => localPath(page, language);
  const input = request.path === undefined ? request : { ...request, path: pagePathname(request.path, language) };
  const collections = routedCollections(input.collections);
  if (!selectedPage(input, collections)) return null;
  return withDraftBuild({ ...input, collections, language, languages }, config, signal, async (output) => {
    const index = await previewIndex(output, config, input, capturePages &&
      ((pages) => capturePages(new Map([...pages].map(([page, file]) => [address(page), file])))));
    if (!index) return null;
    const { file, path, paths, pageRecords } = index;
    if ((await stat(file)).size > 2 * 1024 * 1024) throw new Error("Page exceeds preview size limit.");
    if (runtimeScripts.length > maxRuntimeScripts || runtimeScripts.some(script => typeof script !== "string" || script.length > maxRuntimeScriptLength)) {
      throw new Error("Preview hydration scripts exceed the size limit.");
    }
    const runtime = {
      modules: await collectRuntimeModules(output),
      scripts: [...runtimeScripts]
    };
    return {
      path: address(path), html: await readFile(file, "utf8"), runtime, paths: paths.map(address),
      pageRecords: pageRecords.map((record) => ({ ...record, path: address(record.path) })), mediaOrigin: config.mediaOrigin
    };
  });
}

/** The callback can read the private build only until it resolves. */
export async function withDraftBuild({ language = "", languages = [], collections, ...input }, config, signal, inspect) {
  const cwd = await mkdtemp(join(tmpdir(), `${renderPrefix}${process.pid}-`));
  activeRenders.add(cwd);
  try {
    // Only copy trusted website source. Never reuse the deployable dist directory,
    // inherit a production .env file or pass the renderer credential to Astro.
    for (const name of ["src", "package.json", "astro.config.mjs", "tsconfig.json", "tsconfig.base.json", "public"]) {
      try {
        await cp(join(website, name), join(cwd, name), { recursive: true });
      } catch (error) {
        if (name !== "public" || error.code !== "ENOENT") throw error;
      }
    }
    // Vite and Astro write caches inside node_modules. Keep those private to this
    // request even while a normal build or the editor's dev server is running.
    const modules = join(website, "node_modules");
    await mkdir(join(cwd, "node_modules"));
    for (const name of await readdir(modules)) {
      if (!name.startsWith(".")) await symlink(join(modules, name), join(cwd, "node_modules", name), "dir");
    }
    await writeFile(join(cwd, ".draft-content.json"), JSON.stringify(collections), { mode: 0o600 });
    const build = run(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--silent"], {
      cwd, signal, timeout: 18000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
      env: {
        PATH: process.env.PATH, HOME: cwd, ASTRO_TELEMETRY_DISABLED: "1",
        CONTENT_SOURCE: "draft", THREE_ACTS_DRAFT_WORKER: "1",
        PUBLIC_WORKSPACE: config.workspace, PUBLIC_SITE: config.site, SITE_LANGUAGE: language, SITE_LANGUAGES: languages.join(" "),
        DRAFT_FAQ_ID: input.target?.collectionId === "faqs" ? input.target.recordId : "",
        PUBLIC_MEDIA_ORIGIN: config.mediaOrigin ?? "", VITE_SITE_URL: config.siteUrl ?? "",
        SITE_FEATURES: input.features.filter((name) => name !== "analytics").join(",")
      }
    });
    await Promise.all([build, writeFile(join(cwd, ".builder-pid"), String(build.child.pid ?? ""))]);
    return await inspect(join(cwd, "dist"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
    activeRenders.delete(cwd);
  }
}
