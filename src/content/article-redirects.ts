import { readFile } from "node:fs/promises";
import { planRedirects, toArticle } from "@three-acts/sdk/content";
import { isSiteLinkEnabled } from "../site-capabilities";
import { createSiteContent, type ContentEnvironment } from "./source";
import type { StagingSnapshot } from "./staging";
import { pagePath, routable, warnContent } from "./routable";

/** The SDK's rule for one address segment, as `planRedirects` applies it. */
const isRedirectable = (slug: string) => /^[\p{L}\p{N}_~-][\p{L}\p{N}._~-]*$/u.test(slug);

type Profile = NonNullable<Parameters<typeof isSiteLinkEnabled>[1]> & { journalSource?: string };

/** Resolve aliases from the same published, shared or frozen article collection as the page renderer. */
export async function buildRedirects(env: ContentEnvironment, capabilities: Profile, site: string, staging?: StagingSnapshot) {
  if (env.CONTENT_SOURCE === "draft") return { redirects: {}, moves: [], rules: [] };
  const client = staging ? undefined : createSiteContent({ ...env, JOURNAL_SOURCE_SITE: capabilities.journalSource });
  const [rules, articles] = staging
    ? [staging.redirects, (staging.collections.articles ?? []).flatMap((row) => toArticle(row) ?? [])] as const
    : await Promise.all([client!.listRedirects(), client!.listArticles()]);
  const active = rules.filter(({ sourcePath, targetUrl }) => {
    const source = "/" + sourcePath.replace(/^\/+/, "");
    return isSiteLinkEnabled(source, capabilities, site) && isSiteLinkEnabled(targetUrl, capabilities, new URL(source, site).href);
  });
  // `planRedirects` routes a narrower set of addresses than the site builds, and
  // stops the build on any other. Such an article keeps its page, unredirected.
  // It is left out altogether, so nothing may redirect over its page.
  // The page loaders name what is skipped; this pass only needs the same choice.
  const live = routable("Articles", articles, (article) => article.title, () => {});
  const unseen = new Set(live.filter((article) => !isRedirectable(article.slug)).map((article) => pagePath("/blog", article.slug)));
  const pages = live.map((article) => ({
    ...article,
    previousSlugs: (article.previousSlugs ?? []).filter((slug) => {
      if (isRedirectable(slug) && isRedirectable(article.slug) && !unseen.has(pagePath("/blog", slug))) return true;
      warnContent(`Skipped a redirect. Articles: “${article.title}” had the address ${JSON.stringify(slug)}, which can't be sent to ${JSON.stringify(article.slug)} automatically. Add a redirect in Source if people still use it.`);
      return false;
    })
  }));
  const plan = planRedirects(active, pages.filter((article) => isRedirectable(article.slug)), site);
  const redirects = Object.fromEntries(plan.moves.map(({ sourcePath, targetUrl }) => [
    sourcePath, { status: 301 as const, destination: targetUrl }
  ]));
  // `planRedirects` leaves out old addresses with a query. The routes check those themselves.
  const queried = active.flatMap((rule) => {
    if (!rule.sourcePath.includes("?") || !rule.targetUrl.trim()) return [];
    const to = URL.canParse(rule.targetUrl) ? null : URL.parse(rule.targetUrl, new URL("/" + rule.sourcePath.trim().replace(/^\/+/, ""), site));
    return [{ ...rule, sourcePath: rule.sourcePath.trim(), targetUrl: to ? to.pathname + to.search + to.hash : rule.targetUrl.trim() }];
  });
  return { redirects, ...plan, rules: [...plan.rules, ...queried] };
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
