import assert from "node:assert/strict";
import { execFile } from "node:child_process";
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
  let allowIndexing = true;
  const publication = { site: "test/main", featureDigest: "9add85c17048305af4defef3152127f9a71055c1671181f8855cd6055a7d0129", revision: "7f2f8eef-cef0-4355-9887-ce62ff29706c" };
  const api = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    let data: unknown;
    if (pathname === "/api/site/revision") {
      data = publication;
    } else if (pathname === "/api/site/features") {
      data = { features: ["auth"] };
    } else if (pathname === "/api/content/redirects") {
      data = { redirects: [] };
    } else if (pathname.startsWith("/api/content/collections/") && pathname.endsWith("/records")) {
      const collection = pathname.split("/")[4];
      const records = collection === "site-settings"
        ? [publishedRecord("settings", {
            siteName: "SEO Fixture", titleTemplate: "%s · Studio", allowIndexing,
            locale: allowIndexing ? "zh_Hant_TW" : "en_ZA", faqLanguages: "fr, de, es"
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
              publishedRecord("privacy", { pageName: "Privacy", pagePath: "/privacy", canonicalUrl: "https://other.example/privacy" })
            ]
          : collection === "faqs" ? [
              publishedRecord("q", { question: "When?", answer: "Today", topic: "general" }),
              publishedRecord("r", { question: "Where?", answer: "Here", topic: "general" }),
              publishedRecord("fr", { translationOf: "q", language: "fr", question: "Quand ?", answer: "Aujourd’hui", topic: "general" }),
              publishedRecord("de", { translationOf: "r", language: "de", question: "Wo?", answer: "Hier", topic: "general" })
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

  for (const indexable of [true, false]) {
    allowIndexing = indexable;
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
        SITE_FEATURES: "auth",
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
    const translated = await readFile(join(outDir, "faq", "fr", "index.html"), "utf8");
    assert.equal(byPath.has("/faq/fr"), false);
    assert.ok(translated.includes(`<html lang="fr" data-site-locale="${locale}"`));
    assert.ok(translated.includes(`rel="canonical" href="${siteUrl}/faq/fr"`));
    assert.ok(translated.includes(`hreflang="de" href="${siteUrl}/faq/de"`));
    assert.ok(translated.includes(`"@type":"Question","inLanguage":"${locale}","name":"Where?"`));
    assert.ok(translated.includes(`Shown in ${new Intl.DisplayNames("en", { type: "language" }).of(locale)}`));
    assert.doesNotMatch(translated, /Shown in German|"name":"Wo\?"/);
    assert.doesNotMatch(translated, /\/faq\/es|hreflang="es"/);
    await assert.rejects(readFile(join(outDir, "faq", "es", "index.html")), { code: "ENOENT" });
    const account = await readFile(join(outDir, "account", "index.html"), "utf8");
    const agencies = await readFile(join(outDir, "agencies", "index.html"), "utf8");
    const robots = await readFile(join(outDir, "robots.txt"), "utf8");
    const sitemap = join(outDir, "sitemap.xml");
    assert.ok(home.includes(`<link rel="canonical" href="${siteUrl}/"`));
    assert.ok(home.includes(`name="robots" content="${indexable ? "index,follow" : "noindex,nofollow"}"`));
    assert.match(account, /name="robots" content="noindex,nofollow"/);
    assert.ok(agencies.includes(`<link rel="canonical" href="${siteUrl}/account"`));
    assert.match(robots, /^Allow: \/$/m);
    assert.doesNotMatch(robots, /^Disallow:\s*\//mi);

    if (indexable) {
      assert.ok(robots.includes(`Sitemap: ${siteUrl}/sitemap.xml`));
      const xml = await readFile(sitemap, "utf8");
      assert.ok(xml.includes(`<loc>${siteUrl}/</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/about/</loc>`));
      assert.ok(xml.includes(`<loc>${siteUrl}/faq/fr</loc>`));
      assert.doesNotMatch(xml, /\/faq\/es/);
      assert.doesNotMatch(xml, /\/(?:account|shop|contact)(?:\/|<)/);
      assert.doesNotMatch(xml, /other\.example/);
    } else {
      assert.doesNotMatch(robots, /^Sitemap:/mi);
      await assert.rejects(readFile(sitemap, "utf8"), { code: "ENOENT" });
    }
  }
});
