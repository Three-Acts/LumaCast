import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const astro = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));
const project = fileURLToPath(new URL("..", import.meta.url));
const siteUrl = "https://brand.example";

function publishedRecord(id: string, values: Record<string, string | boolean>) {
  const timestamp = "2026-12-01T00:00:00Z";
  return { id, publishStatus: "published", createdAt: timestamp, modifiedAt: timestamp, values };
}

test("published indexing settings govern Astro HTML, crawl access and the static sitemap", { timeout: 130_000 }, async (context) => {
  let controls: Record<string, boolean | string> = {};
  const features = ["analytics", "auth", "forms"];
  const featureDigest = createHash("sha256").update(JSON.stringify(features)).digest("hex");
  const publication = { site: "test/main", featureDigest, revision: "7f2f8eef-cef0-4355-9887-ce62ff29706c" };
  const api = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    let data: unknown;
    if (pathname === "/api/site/revision") {
      data = publication;
    } else if (pathname === "/api/site/features") {
      data = { features };
    } else if (pathname === "/api/site/media") {
      data = { site: "test/main", files: {} };
    } else if (pathname === "/api/content/redirects") {
      data = { redirects: [] };
    } else if (pathname.startsWith("/api/content/collections/") && pathname.endsWith("/records")) {
      const collection = pathname.split("/")[4];
      const { allowIndexing } = controls;
      const records = collection === "site-settings"
        ? [publishedRecord("settings", {
            siteName: "SEO Fixture", titleTemplate: "%s · Studio", analyticsProvider: allowIndexing ? "plausible" : "fathom", analyticsId: allowIndexing ? "seo.example" : "ABCDEFGH", ...controls,
            locale: allowIndexing ? "zh_Hant_TW" : "en_ZA"
          })]
        : collection === "page-settings"
          ? [
              publishedRecord("home", { pageName: "Home", pagePath: "/" }),
              publishedRecord("about", {
                pageName: "About label", pagePath: "/about", canonicalUrl: "/about/",
                metaTitle: "The studio", metaDescription: "Our work.", ogTitle: "For sharing", ogDescription: "Shared story.",
                searchTitle: "Unused override", searchDescription: "Unused snippet."
              }),
              publishedRecord("agency", { pageName: "Agencies", pagePath: "/agencies", canonicalUrl: "/account" }),
              publishedRecord("faq", { pageName: "FAQ", pagePath: "/faq", canonicalUrl: allowIndexing ? "/faq" : "/shop" }),
              publishedRecord("docs", { pageName: "Docs", pagePath: "/docs", noindex: true }),
              publishedRecord("careers", {
                pageName: "Careers", pagePath: "/careers", searchTitle: "Work with us", searchDescription: "Current roles.",
                searchImage: JSON.stringify({ src: "https://media.seo.example/test/cms-assets/media_library/file/2bbc5855-ff26-48ac-b2a1-e7d5de79c6d5/team.png", width: 10, height: 10 })
              }),
              publishedRecord("privacy", { pageName: "Privacy", pagePath: "/privacy", canonicalUrl: "https://other.example/privacy" })
            ]
          : collection === "faqs" ? [
              publishedRecord("q", { question: "When?", answer: "Today", topic: "general" }),
              publishedRecord("r", { question: "Where?", answer: "Here", topic: "general" })
            ] : [];
      data = { records, total: records.length };
    }
    if (data === undefined) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true, data }));
  });

  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  context.after(() => new Promise<void>((resolve) => api.close(() => resolve())));
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const apiOrigin = `http://127.0.0.1:${address.port}`;
  const scratch = join(project, ".astro");
  await mkdir(scratch, { recursive: true });
  const sandbox = await mkdtemp(join(scratch, "seo-tests-"));
  context.after(() => rm(sandbox, { recursive: true, force: true }));
  const outDir = join(sandbox, "dist");

  const cases: Record<string, boolean | string>[] = [
    { allowIndexing: true },
    { allowIndexing: true, analyticsTracking: "off", blockAiTraining: true, hideLlmsTxt: true },
    { allowIndexing: false, analyticsTracking: "always", blockAiSearch: true }
  ];
  for (const settings of cases) {
    controls = settings;
    const indexable = settings.allowIndexing;
    await execute(process.execPath, [astro, "build", "--outDir", outDir], {
      cwd: project,
      timeout: 60_000,
      env: {
        ...process.env,
        ASTRO_TELEMETRY_DISABLED: "1",
        CONTENT_SOURCE: "api",
        PUBLISH_VERIFY: "1",
        CONTENT_API_ORIGIN: apiOrigin,
        API_ORIGIN: apiOrigin,
        SITE_FEATURES: features.join(","),
        SITE_PRESET: "",
        PUBLIC_API_URL: "",
        PUBLIC_WORKSPACE: "test",
        PUBLIC_SITE: "main",
        PUBLIC_MEDIA_ORIGIN: "https://media.seo.example",
        VITE_SITE_URL: siteUrl,
        VERCEL_ENV: ""
      }
    });

    assert.deepEqual(JSON.parse(await readFile(join(outDir, "three-acts-publication.json"), "utf8")), publication);
    const home = await readFile(join(outDir, "index.html"), "utf8");
    const about = await readFile(join(outDir, "about", "index.html"), "utf8");
    const manifest = JSON.parse(await readFile(join(outDir, "three-acts-pages.json"), "utf8"));
    assert.equal(manifest.site, "test/main");
    assert.equal(manifest.source, "api");
    assert.equal(manifest.canonicalOrigin, siteUrl);
    assert.ok(about.includes(`property="og:url" content="${manifest.canonicalOrigin}/about/"`));
    assert.equal(manifest.titleTemplate, "%s · Studio");
    const byPath = new Map<string, string>(manifest.routes.map(({ path, title }: { path: string; title: string }) => [path, title]));
    assert.equal(byPath.get("/about"), "About");
    assert.equal(byPath.has("/account"), false);
    assert.equal(byPath.has("/shop"), false);
    assert.ok(home.includes(`<title>${byPath.get("/")} · Studio</title>`));
    assert.match(about, /<title>The studio · Studio<\/title>/);
    assert.match(about, /name="description" content="Our work\."/);
    assert.match(about, /property="og:title" content="For sharing"/);
    assert.match(about, /property="og:description" content="Shared story\."/);
    assert.match(about, /"headline":"The studio","description":"Our work\."/);
    assert.doesNotMatch(about, /Unused override|Unused snippet/);
    const locale = indexable ? "zh-Hant-TW" : "en-ZA";
    assert.ok(home.includes(`<html lang="${locale}"`));
    assert.ok(home.includes(`"inLanguage":"${locale}"`));
    assert.ok(home.includes(`property="og:locale" content="${indexable ? "zh_TW" : "en_ZA"}"`));
    const account = await readFile(join(outDir, "account", "index.html"), "utf8");
    const agencies = await readFile(join(outDir, "agencies", "index.html"), "utf8");
    const robots = await readFile(join(outDir, "robots.txt"), "utf8");
    const sitemap = join(outDir, "sitemap.xml");
    assert.ok(home.includes(`<link rel="canonical" href="${siteUrl}/"`));
    assert.ok(home.includes(`name="robots" content="${indexable ? "index,follow" : "noindex,nofollow"}"`));
    assert.match(account, /name="robots" content="noindex,nofollow"/);
    assert.ok(agencies.includes(`<link rel="canonical" href="${siteUrl}/account"`));
    assert.match(robots, /^User-agent: \*\nAllow: \/\n/);
    assert.equal(robots.includes("User-agent: OAI-SearchBot\nUser-agent: Claude-SearchBot\nDisallow: /"), Boolean(settings.blockAiSearch));
    assert.equal(robots.includes("User-agent: GPTBot\nUser-agent: ClaudeBot\nUser-agent: Google-Extended\nDisallow: /"), Boolean(settings.blockAiTraining));
    assert.equal(home.includes('data-analytics-id="' + (indexable ? "seo.example" : "ABCDEFGH") + '"'), settings.analyticsTracking !== "off");
    if (settings.analyticsTracking !== "off") assert.ok(home.includes(`data-consent="${settings.analyticsTracking ?? "ask"}"`));
    // One language needs no switcher, language script or alternate addresses.
    assert.doesNotMatch(home, /hreflang|data-languages|data-language=/);
    const page = (path: string) => readFile(join(outDir, path, "index.html"), "utf8");
    const robotsOf = (html: string) => /name="robots" content="([^"]+)"/.exec(html)?.[1];
    // No page-settings record: indexable. Saved noindex and utility pages: never.
    assert.equal(robotsOf(await page("contact")), indexable ? "index,follow" : "noindex,nofollow");
    for (const path of ["docs", "account/password", "sign-in", "sign-up"]) assert.equal(robotsOf(await page(path)), "noindex,nofollow", path);
    const careers = await page("careers");
    assert.match(careers, /<title>Work with us · Studio<\/title>/);
    assert.match(careers, /name="description" content="Current roles\."/);
    assert.match(careers, /property="og:image" content="https:\/\/media\.seo\.example\/[^"]+team\.png"/);
    // Legal, consent and sign-in wording names the client's site.
    assert.match(await page("terms"), /This site and its content belong to SEO Fixture/);
    assert.match(await page("privacy"), /name="description" content="How SEO Fixture collects/);
    assert.match(await page("sign-in"), /Sign in to your SEO Fixture account/);
    assert.match(await page("sign-up"), /Create your SEO Fixture account/);
    assert.match(await page("contact"), /I consent to SEO Fixture storing these details/);
    assert.match(agencies, /I consent to SEO Fixture storing these details/);
    const llms = join(outDir, "llms.txt");
    if (settings.hideLlmsTxt || !indexable) {
      await assert.rejects(readFile(llms, "utf8"), { code: "ENOENT" });
    } else {
      const guide = await readFile(llms, "utf8");
      assert.match(guide, /^# SEO Fixture/);
      assert.ok(guide.includes(`(${siteUrl}/about/)`));
      assert.doesNotMatch(guide, /\/account|other\.example|\/shop/);
    }

    if (indexable) {
      assert.ok(robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`));
      const xml = await readFile(sitemap, "utf8");
      assert.ok(xml.includes(`<loc>${siteUrl}/</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/about/</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/faq</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/contact</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/careers</loc>`));
      assert.doesNotMatch(xml, /\/(?:account|shop|docs|sign-in|sign-up|password)(?:\/|<)/);
      assert.doesNotMatch(xml, /other\.example/);
    } else {
      assert.doesNotMatch(robots, /^Sitemap:/mi);
      await assert.rejects(readFile(sitemap, "utf8"), { code: "ENOENT" });
    }
  }
});
