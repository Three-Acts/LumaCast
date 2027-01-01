import { spawn } from "node:child_process";
import { mkdir, readdir, readFile, rename, rm, stat } from "node:fs/promises";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { toSiteSettings, type RedirectRule, type SiteSettings } from "@three-acts/sdk/content";
import { languageFolder, localPath } from "../lib/locale";
import { createSiteContent, type ContentEnvironment } from "./source";
import type { StagingSnapshot } from "./staging";

/** The website's other languages and who sees them, from the same settings its pages are built from. */
export async function siteLanguages(env: ContentEnvironment, staging?: StagingSnapshot): Promise<Pick<SiteSettings, "languages" | "languageRules">> {
  const [row] = staging ? staging.collections["site-settings"] ?? [] : await createSiteContent(env).listRecords("site-settings");
  return row ? toSiteSettings(row) : { languages: [], languageRules: {} };
}

/** The same redirects under every language's own address. */
export function inEveryLanguage<T extends Pick<RedirectRule, "sourcePath" | "targetUrl">>(rules: readonly T[], languages: readonly string[], site: string): T[] {
  const { host } = new URL(site);
  // An editor may have pasted the full address of one of the website's own pages.
  const page = (target: string) => {
    const url = /^https?:/i.test(target) ? URL.parse(target) : null;
    return url?.host === host ? url.href.slice(url.origin.length) : target;
  };
  return [...rules, ...languages.flatMap((language) => rules.map((rule) => ({
    ...rule,
    sourcePath: localPath(`/${rule.sourcePath.replace(/^\/+/, "")}`, language, languages),
    targetUrl: localPath(page(rule.targetUrl), language, languages)
  })))];
}

/** Where translated questions lived before a website had languages: `/faq/fr` is now `/fr/faq`. */
export const formerFaqPages = (languages: readonly string[]): RedirectRule[] =>
  languages.map((language) => ({ sourcePath: `/faq/${language}`, targetUrl: localPath("/faq", language), statusCode: 301, permanent: true }));

// Files the default language's build writes for the whole website.
const siteFiles = ["404.html", "llms.txt", "robots.txt", "sitemap.xml"];

/**
 * Builds the website once more for each language, into a folder of its own.
 * Astro renders one language per process, so a page never has to know that
 * there are others. Scripts and styles are shared, whichever build made them.
 */
export async function buildLanguages(dir: URL, languages: readonly string[], staging?: StagingSnapshot) {
  for (const language of languages) {
    const folder = new URL(`.${languageFolder(language)}/`, dir);
    if (await stat(folder).catch(() => null)) {
      throw new Error(`The website has a page at ${languageFolder(language)}, where its ${language} version goes. Change that page's address or remove the language.`);
    }
    await build(language, languages, folder, staging);
    await Promise.all(siteFiles.map((name) => rm(new URL(name, folder), { force: true })));
    await shareAssets(new URL("_astro/", folder), new URL("_astro/", dir));
  }
}

function build(language: string, languages: readonly string[], folder: URL, staging?: StagingSnapshot): Promise<void> {
  const child = spawn(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--outDir", fileURLToPath(folder)], {
    stdio: "inherit",
    env: { ...process.env, SITE_LANGUAGE: language, SITE_LANGUAGES: languages.join(" "), ...(staging && { SOURCE_STAGING_REVISION: staging.revision }) }
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(`The ${language} website could not be built.`)));
  });
}

async function shareAssets(from: URL, to: URL) {
  const files = await readdir(from, { recursive: true, withFileTypes: true }).catch((error) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const file of files.filter((entry) => entry.isFile())) {
    const source = `${file.parentPath.replace(/\/$/, "")}/${file.name}`;
    const target = fileURLToPath(to) + source.slice(fileURLToPath(from).length);
    const existing = await readFile(target).catch(() => null);
    if (existing && !existing.equals(await readFile(source))) throw new Error(`Two languages built a different ${file.name}.`);
    await mkdir(dirname(target), { recursive: true });
    await rename(source, target);
  }
  await rm(from, { recursive: true, force: true });
}
