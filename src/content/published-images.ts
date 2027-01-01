import { readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createApiClient } from "@three-acts/sdk";
import type { RedirectRule } from "@three-acts/sdk/content";
import type { ContentEnvironment } from "./source";
import type { StagingSnapshot } from "./staging";
import { patientFetch } from "./patient-fetch";

type Env = ContentEnvironment & { PUBLIC_MEDIA_ORIGIN?: string };
type Lookup = { site: string; files: Record<string, string>; revision?: string };
const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const id = "[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}";

async function published(paths: string[], env: Env) {
  const workspace = env.PUBLIC_WORKSPACE!.trim();
  const site = env.PUBLIC_SITE?.trim() || "main";
  const origin = (env.CONTENT_API_ORIGIN || env.API_ORIGIN)?.replace(/\/+$/, "");
  if (!origin) throw new Error("A content API origin is required for website images.");
  const { apiFetch } = createApiClient({ baseUrl: origin + "/api", workspace, site, fetch: patientFetch() });
  const files: Record<string, string> = {};
  let revision: string | undefined;
  for (let i = 0; i < paths.length; i += 100) {
    const batch = paths.slice(i, i + 100);
    const result = await apiFetch<Lookup>("/site/media", {
      method: "POST", cache: "no-store", credentials: "omit",
      headers: { "content-type": "application/json" }, body: JSON.stringify({ paths: batch })
    });
    if (result?.site !== workspace + "/" + site || !result.files || (i && revision !== result.revision)) {
      throw new Error("Website image publication changed or did not match this site.");
    }
    revision = result.revision;
    for (const path of batch) if (Object.hasOwn(result.files, path)) files[path] = result.files[path];
  }
  return files;
}

/** Resolve literal Source URLs in the rendered release, including srcset,
 * background images, social metadata and links to PDFs, videos and other files. Never consult working asset records.
 * Returns the redirect rules with the same replacements applied to their targets. */
export async function resolvePublishedImages(
  dir: URL, env: Env, staging?: StagingSnapshot, rules: RedirectRule[] = []
): Promise<RedirectRule[]> {
  const origin = env.PUBLIC_MEDIA_ORIGIN;
  const workspace = env.PUBLIC_WORKSPACE?.trim();
  if (!origin || !workspace || (env.CONTENT_SOURCE !== "api" && env.CONTENT_SOURCE !== "staging")) return rules;
  const site = env.PUBLIC_SITE?.trim() || "main";
  if (env.CONTENT_SOURCE === "staging" && staging?.site !== workspace + "/" + site) {
    throw new Error("Missing image snapshot for this staging site.");
  }
  const prefix = "/" + workspace + (site === "main" ? "" : "/sites/" + site) + "/cms-assets/media_library/file/";
  const name = /[a-z0-9.-]+/.source;
  const extension = /(?:\.[a-z0-9-]+)?/.source;
  const key = "(?:/(?:(?:images|videos|audio|files|media|cms-images|pdf)/)?" + name + "_" + id + extension + "|" + escape(prefix) + id + "/" + name + ")";
  const valid = new RegExp("^" + key + "$");
  const link = new RegExp("(?<![a-zA-Z0-9+./_-])" + escape(origin) + "(" + key + ")(?=$|[?#\\s\\x22'<>),&\\\\])", "g");
  const files = new Set<string>();
  const paths = new Set<string>();
  const base = fileURLToPath(dir);
  for (const entry of await readdir(base, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !/\.(?:html|css|json|js|mjs|xml|svg|webmanifest)$/.test(entry.name)) continue;
    const filename = join(entry.parentPath, entry.name);
    for (const match of (await readFile(filename, "utf8")).matchAll(link)) {
      paths.add(match[1]);
      files.add(filename);
    }
  }
  for (const { targetUrl } of rules) {
    for (const match of String(targetUrl).matchAll(link)) paths.add(match[1]);
  }
  if (!paths.size) return rules;
  const mapping = staging ? staging.media ?? {} : await published([...paths], env);
  const resolve = (text: string) => text.replace(link, (url, path: string) => {
    if (!Object.hasOwn(mapping, path)) return url;
    const target = mapping[path];
    if (typeof target !== "string" || !valid.test(target) || target.endsWith("/..") || target.endsWith("/.")) {
      throw new Error("Invalid published image key.");
    }
    return origin + target;
  });
  for (const filename of files) {
    const text = await readFile(filename, "utf8");
    const next = resolve(text);
    if (text !== next) await writeFile(filename, next);
  }
  return rules.map((rule) => ({ ...rule, targetUrl: resolve(String(rule.targetUrl)) }));
}
