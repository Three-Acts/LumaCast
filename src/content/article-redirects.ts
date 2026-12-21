import { readFile } from "node:fs/promises";
import { planRedirects, toArticle } from "@three-acts/sdk/content";
import { isSiteLinkEnabled } from "../site-capabilities";
import { createSiteContent, type ContentEnvironment } from "./source";
import type { StagingSnapshot } from "./staging";

type Profile = NonNullable<Parameters<typeof isSiteLinkEnabled>[1]> & { journalSource?: string };

/** Resolve aliases from the same published, shared or frozen article collection as the page renderer. */
export async function buildRedirects(env: ContentEnvironment, capabilities: Profile, site: string, staging?: StagingSnapshot) {
  if (env.CONTENT_SOURCE === "draft") return { redirects: {}, moves: [] };
  const client = staging ? undefined : createSiteContent({ ...env, JOURNAL_SOURCE_SITE: capabilities.journalSource });
  const [rules, articles] = staging
    ? [staging.redirects, (staging.collections.articles ?? []).flatMap((row) => toArticle(row) ?? [])] as const
    : await Promise.all([client!.listRedirects(), client!.listArticles()]);
  const active = rules.filter(({ sourcePath, targetUrl }) => {
    const source = "/" + sourcePath.replace(/^\/+/, "");
    return isSiteLinkEnabled(source, capabilities, site) && isSiteLinkEnabled(targetUrl, capabilities, new URL(source, site).href);
  });
  const plan = planRedirects(active, articles, site);
  const redirects = Object.fromEntries(plan.rules.map(({ sourcePath, statusCode, targetUrl }) => [
    sourcePath, { status: statusCode, destination: targetUrl }
  ]));
  return { redirects, moves: plan.moves };
}

/** The release marker is written only after the actual static files have both passed. */
export async function verifyArticleRedirects(dir: URL, moves: ReturnType<typeof planRedirects>["moves"]) {
  const read = (path: string) => readFile(new URL(path.slice(1) + "/index.html", dir), "utf8");
  const checked = new Set<string>();
  for (const { sourcePath, targetUrl } of moves) {
    const source = await read(sourcePath);
    const destination = /<meta http-equiv="refresh" content="0;url=([^"]+)"/i.exec(source)?.[1];
    if (destination?.replace(/\/$/, "") !== encodeURI(targetUrl)) throw new Error("Missing redirect from " + sourcePath + " to " + targetUrl);
    if (checked.has(targetUrl)) continue;
    const page = await read(targetUrl);
    const canonical = /<link rel="canonical" href="([^"]+)"/i.exec(page)?.[1];
    if (!canonical || new URL(canonical).pathname.replace(/\/$/, "") !== encodeURI(targetUrl) || /<meta http-equiv="refresh"/i.test(page)) {
      throw new Error("Missing article at " + targetUrl);
    }
    checked.add(targetUrl);
  }
}
