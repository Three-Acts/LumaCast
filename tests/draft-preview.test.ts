import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { createContentClient } from "@three-acts/sdk/content";
import { createSiteContent } from "../src/content/source";
import { draftTransport } from "../src/content/draft";
import { pageFor, previewIndex, rewriteRelativeImports } from "../scripts/draft-preview/render.mjs";
import { writePageRoutes } from "../src/content/page-routes";
import { previewServer, settings } from "../scripts/draft-preview/server.mjs";

const config = settings({ PUBLIC_WORKSPACE: "cedar", PUBLIC_SITE: "shop", DRAFT_PREVIEW_SECRET: "test-only".repeat(5) });
const row = {
  id: "one", createdAt: "2026-12-01", modifiedAt: "2026-12-03", publishStatus: "draft" as const,
  values: { title: "Working copy", slug: "first", pagePath: "/about/" }
};
const data = { workspace: "cedar", site: "shop", features: [], collections: { articles: [row] } };

test("the normal build cannot enable the private transport with a content setting", () => {
  assert.throws(() => createSiteContent({ CONTENT_SOURCE: "draft" }), /isolated preview worker/);
  assert.throws(() => settings({ PUBLIC_WORKSPACE: "cedar" }), /SECRET/);
  assert.throws(() => settings({ DRAFT_PREVIEW_SECRET: config.secret }), /WORKSPACE/);
});

test("the SDK reads draft and queued rows, including later pages, without public redirects", async () => {
  const articles = Array.from({ length: 211 }, (_, i) => ({
    ...row, id: String(i), publishStatus: i ? "draft" as const : "queued_to_publish" as const,
    values: { title: "Working copy " + i, slug: "article-" + i }
  }));
  const content = createContentClient({ origin: "http://draft.local", fetch: draftTransport({ articles }) });
  assert.equal((await content.getArticle("article-0"))?.title, "Working copy 0");
  assert.equal((await content.getArticle("article-210"))?.title, "Working copy 210");
  assert.deepEqual(await content.listRedirects(), []);
  assert.deepEqual(await content.listProducts(record => record), []);
});

test("the website resolves the selected record to its own page, with explicit page selection taking precedence", () => {
  const target = { collectionId: "articles", recordId: row.id };
  assert.equal(pageFor({ ...data, target }), "/blog/first");
  assert.equal(pageFor({ ...data, target, path: "/faq/" }), "/faq");
  assert.equal(pageFor({ ...data, target: { ...target, recordId: "missing" } }), null);
  assert.equal(pageFor({ collections: { "page-settings": [row] }, target: { collectionId: "page-settings", recordId: row.id } }, new Set(["/about"])), "/about");
  assert.equal(pageFor({ ...data, collections: { products: [row] }, target: { collectionId: "products", recordId: row.id } }), "/shop/first");
});

test("the draft build discovers Services, keeps its saved page owner and retires it with the website", async t => {
  const dir = await mkdtemp(join(tmpdir(), "draft-pages-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, "services", "index.html");
  const marker = Buffer.from(JSON.stringify({ path: "/services", title: "What we do", description: "Services", titleTemplate: "%s" })).toString("base64url");
  await mkdir(join(dir, "services"));
  await writeFile(file, '<head><meta name="viewport" data-page-defaults="' + marker + '"></head>');
  await writeFile(join(dir, "index.html"), "<head></head>");
  const route = { pathname: "services/" };
  const writeIndex = (pages: { pathname: string }[]) => writePageRoutes(pathToFileURL(dir + "/"), pages, {
    PUBLIC_WORKSPACE: config.workspace, PUBLIC_SITE: config.site, CONTENT_SOURCE: "draft"
  });
  await writeIndex([route]);
  const target = { collectionId: "page-settings", recordId: row.id };
  const settings = { ...row, values: { pagePath: "/services", pageName: "Our projects" } };
  const input = { target, collections: { "page-settings": [settings] } };
  assert.equal((await previewIndex(dir, config, input))?.file, file);
  settings.values.pageName = "Our work";
  assert.deepEqual((await previewIndex(dir, config, { ...input, path: "/" }))?.pageRecords, [{ path: "/services", ...target }]);
  await assert.rejects(previewIndex(dir, { ...config, site: "other" }, input), /Invalid preview page index/);
  const manifest = join(dir, "three-acts-pages.json");
  const index = { version: 1, site: "cedar/shop", source: "api", routes: [{ path: "/services" }] };
  await writeFile(manifest, JSON.stringify(index));
  await assert.rejects(previewIndex(dir, config, input), /Invalid preview page index/);
  await writeFile(manifest, JSON.stringify({ ...index, source: "draft", routes: [{ path: "invalid" }] }));
  await assert.rejects(previewIndex(dir, config, input), /Invalid preview page route/);
  await writeIndex([]);
  assert.equal(await previewIndex(dir, config, input), null);
  assert.deepEqual((await previewIndex(dir, config, { ...input, path: "/" }))?.pageRecords, []);
  await writeIndex([route]);
  await rm(file);
  assert.equal(await previewIndex(dir, config, input), null);
});

test("runtime modules rewrite only literal relative module specifiers", () => {
  const source = [
    "import value from './chunk.js';",
    "export { other } from '../other.mjs';",
    "const load = () => import('./lazy.js');",
    "const dynamic = name => import('./' + name + '.js');",
    "const label = \"import('./not-a-module.js')\";",
    "import external from 'some-package';"
  ].join("\n");
  const rewritten = rewriteRelativeImports(source, "/_astro/pages/page.js", new Set([
    "/_astro/pages/chunk.js", "/_astro/other.mjs", "/_astro/pages/lazy.js"
  ]));
  assert.match(rewritten, /from 'acts-preview:pages\/chunk\.js'/);
  assert.match(rewritten, /from 'acts-preview:other\.mjs'/);
  assert.match(rewritten, /import\("acts-preview:pages\/lazy\.js"\)/);
  assert.ok(rewritten.includes("import('./' + name + '.js')"));
  assert.match(rewritten, /"import\('\.\/not-a-module\.js'\)"/);
  assert.match(rewritten, /from 'some-package'/);
  assert.throws(() => rewriteRelativeImports("import './missing.js'", "/_astro/page.js", new Set()), /unsupported relative import/);
  assert.throws(() => rewriteRelativeImports("", "/_astro/../outside.js", new Set()), /Invalid preview module path/);
});

test("the renderer accepts only a signed server request for the pinned site and keeps HTML off GET routes", async t => {
  let count = 0;
  const server = previewServer(config, async () => {
    count++;
    return { html: "private", path: "/", paths: ["/"], runtime: { modules: { "/_astro/client.js": "Y29uc3Q=" }, scripts: ["trusted"] } };
  });
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const post = (body: object, secret = config.secret) => fetch(origin + "/render", {
    method: "POST", headers: { Authorization: "Bearer " + secret, "Content-Type": "application/json" }, body: JSON.stringify(body)
  });
  assert.equal((await post(data, "wrong")).status, 401);
  assert.equal((await post({ ...data, workspace: "other" })).status, 403);
  assert.equal((await post({ ...data, site: "main" })).status, 403);
  assert.equal(count, 0);
  const page = await post(data);
  assert.match(page.headers.get("cache-control") ?? "", /no-store/);
  assert.deepEqual(await page.json(), {
    html: "private", path: "/", paths: ["/"], runtime: { modules: { "/_astro/client.js": "Y29uc3Q=" }, scripts: ["trusted"] }
  });
  assert.equal((await fetch(origin + "/render")).status, 404);
  assert.equal((await fetch(origin + "/dist/index.html")).status, 404);
  assert.equal((await fetch(origin + "/_astro/client.js")).status, 404);
  assert.equal(count, 1);
});

test("a real isolated Web build opens a selected non-first FAQ and leaves the public output alone", { timeout: 40_000 }, async () => {
  const { render } = await import("../scripts/draft-preview/render.mjs");
  const { readFile } = await import("node:fs/promises");
  const publicPage = () => readFile("dist/faq/index.html", "utf8").catch(() => null);
  const original = await publicPage();
  const faq = (id: string, sortOrder: number) => ({
    ...row, id, values: { topic: "general", question: "Question " + id, answer: "Saved answer " + id, sortOrder }
  });
  const first = { ...faq("first", 1), publishStatus: "published" };
  const second = faq("second", 2);
  const french = { ...first, id: "fr", values: { ...first.values, language: "fr", translationOf: second.id, question: "Quand ?", answer: "Aujourd’hui" } };
  const result = await render({
    ...data, target: { collectionId: "faqs", recordId: second.id },
    faqBaseline: { ...second, publishStatus: "published", values: { ...second.values, answer: "Previous public answer" } },
    collections: {
      faqs: [first, second, french],
      "site-settings": [{ ...row, values: { locale: "en_ZA", faqLanguages: "fr, de" } }]
    }
  }, config);
  assert.equal(result?.path, "/faq");
  assert.ok(result.paths.includes("/faq"));
  assert.ok(result.paths.includes("/faq/fr"));
  assert.ok(!result.paths.includes("/faq/de"));
  assert.match(result.html, /<html lang="en-ZA" data-site-locale="en-ZA"/);
  assert.match(result.html, /Saved answer first/);
  assert.doesNotMatch(result.html, /Previous public answer/);
  const details = result.html.match(/<details\b[^>]*>[\s\S]*?<\/details>/g) ?? [];
  const selected = details.find((item: string) => item.includes("Saved answer second"));
  assert.match(selected ?? "", /^<details\b[^>]*\bopen\b/);
  assert.ok(!result.html.includes(config.secret));
  assert.equal(typeof result.runtime, "object");
  assert.ok(Object.keys(result.runtime.modules).length > 0);
  assert.ok(Object.keys(result.runtime.modules).length <= 160);
  for (const [key, value] of Object.entries(result.runtime.modules)) {
    assert.match(key, /^\/_astro\/[A-Za-z0-9_./-]+\.m?js$/);
    assert.ok(!key.includes(".."));
    assert.equal(typeof value, "string");
    assert.match(value, /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/);
  }
  assert.equal(result.runtime.scripts.length, 6);
  assert.ok(result.runtime.scripts.every((script: string) => typeof script === "string" && script.length <= 32_768));
  assert.ok(result.runtime.scripts.some((script: string) => script.includes("customElements.get(`astro-island`)")));
  assert.equal(await publicPage(), original);
});

test("ambiguous and incomplete routes never select another record or default to the homepage", () => {
  const select = (collectionId: string, values: object, recordId = row.id) => pageFor({
    collections: { [collectionId]: [{ ...row, values }] }, target: { collectionId, recordId }
  });
  for (const collection of ["articles", "authors", "article-categories", "products", "product-categories"]) {
    for (const slug of ["", "   ", "trailing ", "../unsafe", "nested/path", "a".repeat(256), null, 7]) {
      assert.equal(select(collection, { slug }), null);
    }
    const duplicate = { ...row, id: "two", values: { slug: row.values.slug.toUpperCase() } };
    for (const records of [[row, duplicate], [duplicate, row]]) {
      for (const record of records) {
        assert.equal(pageFor({ collections: { [collection]: records }, target: { collectionId: collection, recordId: record.id } }), null);
      }
    }
  }
  assert.equal(select("custom-projects", row.values), null);
  assert.equal(select("page-settings", { pagePath: "" }), null);
  assert.equal(select("page-settings", { pagePath: "/blog/first" }), null);
  assert.equal(select("site-settings", { siteName: "Draft site" }), "/");
  assert.equal(select("testimonials", { quote: "My review" }), "/about");
  const testimonials = Array.from({ length: 5 }, (_, i) => ({
    ...row, id: String(i), values: { featured: true, quote: "Review " + i, sortOrder: i }
  }));
  assert.equal(pageFor({ collections: { testimonials }, target: { collectionId: "testimonials", recordId: "4" } }), null);
});

test("a private account draft offers sign-in without redirecting the frame", { timeout: 40_000 }, async () => {
  const { render } = await import("../scripts/draft-preview/render.mjs");
  const result = await render({ ...data, features: ["auth"], path: "/account" }, config);
  assert.equal(result?.path, "/account");
  assert.match(result.html, /Customer accounts are private/);
  assert.match(result.html, /href="\/sign-in">Preview the sign-in page/);
  assert.ok(result.paths.includes("/sign-in"));
  assert.doesNotMatch(result.html, /component-url="[^"]*account-page/i);
});

test("an unfinished storefront cannot interrupt a valid article preview", { timeout: 40_000 }, async () => {
  const { render } = await import("../scripts/draft-preview/render.mjs");
  const products = ["", " ", "invalid/path", "duplicate", "duplicate", "ready"].map((slug, index) => ({
    ...row, id: String(index), values: { title: "Product " + index, slug, price: 10, currency: "USD" }
  }));
  const input = { ...data, features: ["commerce"], collections: { ...data.collections, products } };
  const result = await render({ ...input, target: { collectionId: "articles", recordId: row.id } }, config);
  assert.equal(result?.path, "/blog/first");
  assert.match(result.html, /Working copy/);
  assert.deepEqual(result.paths.filter((path: string) => path.startsWith("/shop/")), ["/shop/ready"]);
  assert.deepEqual(result.pageRecords, [
    { path: "/blog/first", collectionId: "articles", recordId: row.id },
    { path: "/shop/ready", collectionId: "products", recordId: "5" }
  ]);
  const runtimeJavaScript = Object.values(result.runtime.modules).map(value => Buffer.from(value, "base64").toString("utf8")).join("\n");
  assert.ok(runtimeJavaScript.includes("This draft preview is read-only."));
  assert.ok(runtimeJavaScript.includes("draft_preview_read_only"));
  for (const product of products.slice(0, -1)) {
    assert.equal(await render({ ...input, target: { collectionId: "products", recordId: product.id } }, config), null);
  }
  assert.equal(input.collections.products.length, products.length);
});

test("mapped settings and testimonials appear on the selected generated page", { timeout: 40_000 }, async () => {
  const { render } = await import("../scripts/draft-preview/render.mjs");
  const collections = {
    testimonials: [{ ...row, values: { quote: "The selected draft quote", customerName: "Example Customer" } }],
    "site-settings": [{ ...row, values: { siteName: "Draft site", defaultMetaDescription: "The draft footer description" } }],
    "page-settings": [
      { ...row, values: { pagePath: "/about/", pageName: "Our team", metaTitle: "The draft about title" } },
      { ...row, id: "disabled", values: { pagePath: "/shop", pageName: "Store" } }
    ]
  };
  const preview = (collectionId: string) => render({ ...data, collections, target: { collectionId, recordId: row.id } }, config);
  const about = await preview("testimonials");
  assert.equal(about?.path, "/about");
  assert.match(about.html, /The selected draft quote/);
  assert.match(about.html, /The draft about title/);
  assert.deepEqual(about.pageRecords, [{ path: "/about", collectionId: "page-settings", recordId: row.id }]);
  const home = await preview("site-settings");
  assert.equal(home?.path, "/");
  assert.match(home.html, /The draft footer description/);
});
