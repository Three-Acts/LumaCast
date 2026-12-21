import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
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
import { sortTestimonials, toTestimonial } from "@three-acts/sdk/content";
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

// These are the routes owned by this particular website. Client sites can change
// them alongside getStaticPaths, without changing Source or the platform API.
const detailRoutes = new Map([
  ["custom-guides", "/docs/"],
  ["articles", "/blog/"],
  ["authors", "/authors/"],
  ["article-categories", "/blog/category/"],
  ["products", "/shop/"],
  ["product-categories", "/shop/category/"]
]);

function pagePath(value) {
  if (value === "/") return "/";
  return typeof value === "string" && /^\/[\w-]+(?:\/[\w-]+)*\/?$/.test(value) ? value.replace(/\/$/, "") : null;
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
    result[id] = uniqueRoutes(collections[id], ({ slug }) =>
      typeof slug === "string" && /^[\w-]{1,255}$/.test(slug) ? slug : null);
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

function selectedPage({ path, target }, collections, settingsPages) {
  if (path !== undefined) return pagePath(path);
  if (!target) return "/";
  const { collectionId, recordId } = target;
  const rows = collections[collectionId];
  if (!Array.isArray(rows)) return null;
  const values = rows.find(row => row.id === recordId)?.values;
  if (!values) return null;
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
  if (collectionId === "faqs") return FAQ_TOPICS.some(topic => topic.value === values.topic) ? "/faq" : null;
  if (collectionId === "testimonials") {
    // Match about.astro's actual selection rather than previewing an unrelated quote.
    const shown = pickFeaturedTestimonials(sortTestimonials(rows.map(toTestimonial)), 3, 4);
    return shown.some(item => item.id === recordId) ? "/about" : null;
  }
  const prefix = detailRoutes.get(collectionId);
  return prefix ? prefix + values.slug : null;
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
    if (path !== "/" && !/^\/[\w-]+(?:\/[\w-]+)*$/.test(path)) continue;
    pages.set(path, join(entry.parentPath, entry.name));
  }
  return pages;
}

/** Discover settings in the same private build as the document. Never read a
 * production manifest, which may have a different set of routes or features. */
export async function previewIndex(output, config, input) {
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
  const records = pageRecords(paths, input.collections, settings);
  const owners = new Set(records.filter(record => record.collectionId === "page-settings").map(record => record.path));
  const path = selectedPage(input, input.collections, owners);
  if (!path || !pages.has(path)) return null;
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

/** A fresh build also resets the SDK and loader caches and discovers new slugs. */
export async function render(input, config, signal) {
  const collections = routedCollections(input.collections);
  if (!selectedPage(input, collections)) return null;
  return withDraftBuild({ ...input, collections }, config, signal, async output => {
    const index = await previewIndex(output, config, { ...input, collections });
    if (!index) return null;
    const { file, path, paths, pageRecords } = index;
    if ((await stat(file)).size > 2 * 1024 * 1024) throw new Error("Page exceeds preview size limit.");
    if (runtimeScripts.length > maxRuntimeScripts || runtimeScripts.some(script => typeof script !== "string" || script.length > maxRuntimeScriptLength)) {
      throw new Error("Preview hydration scripts exceed the size limit.");
    }
    const runtime = { modules: await collectRuntimeModules(output), scripts: [...runtimeScripts] };
    return { path, html: await readFile(file, "utf8"), runtime, paths, pageRecords, mediaOrigin: config.mediaOrigin };
  });
}

/** The callback can read the private build only until it resolves. */
export async function withDraftBuild(input, config, signal, inspect) {
  const { collections } = input;
  const cwd = await mkdtemp(join(tmpdir(), "three-acts-render-"));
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
    // Keep the selected working copy separate from its published FAQ. A
    // translation or another route must still resolve against the live value.
    const baseline = input.faqBaseline;
    if (input.target?.collectionId === "faqs" && baseline?.id === input.target.recordId && baseline?.publishStatus === "published") {
      collections["preview-faq-baseline"] = [baseline];
    }
    await writeFile(join(cwd, ".draft-content.json"), JSON.stringify(collections), { mode: 0o600 });
    await run(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--silent"], {
      cwd, signal, timeout: 18000, killSignal: "SIGKILL", maxBuffer: 1024 * 1024,
      env: {
        PATH: process.env.PATH, HOME: cwd, ASTRO_TELEMETRY_DISABLED: "1",
        CONTENT_SOURCE: "draft", THREE_ACTS_DRAFT_WORKER: "1",
        PUBLIC_WORKSPACE: config.workspace, PUBLIC_SITE: config.site,
        PUBLIC_MEDIA_ORIGIN: config.mediaOrigin ?? "", VITE_SITE_URL: config.siteUrl ?? "",
        DRAFT_FAQ_ID: input.target?.collectionId === "faqs" ? input.target.recordId : "",
        SITE_FEATURES: input.features.filter((name) => name !== "analytics").join(",")
      }
    });
    return await inspect(join(cwd, "dist"));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
