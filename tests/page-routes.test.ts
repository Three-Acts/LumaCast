import assert from "node:assert/strict";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { offlinePaths, removeOfflinePages, writePageRoutes } from "../src/content/page-routes.ts";

test("build output restricts discovery to matching editable routes, including renamed custom pages", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "web-pages-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const route = { path: "/services", title: "Services", description: "Design & development." };
  const marker = (path: string) => {
    const data = Buffer.from(JSON.stringify({ ...route, path, titleTemplate: "%s · Studio" })).toString("base64url");
    return `<meta name="viewport" content="width=device-width, initial-scale=1.0" data-page-defaults="${data}">`;
  };
  async function render(path: string, html: string) {
    const dir = join(output, path);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "index.html"), html);
  }
  await render("", `<head>${marker("/")}</head>`);
  await render("services", `<head>${marker(route.path)}</head>`);
  await render("faq/es", `<head>${marker("/faq")}</head>`);
  await render("account", `<head></head><body>${marker("/account")}</body>`);
  const build = async (source: string, extra: string) => {
    const pages = ["", extra, "faq/es/", "account/", "404"].map(pathname => ({ pathname }));
    await writePageRoutes(pathToFileURL(output + "/"), pages, { CONTENT_SOURCE: source, PUBLIC_WORKSPACE: "agency", PUBLIC_SITE: "studio" }, "https://brand.example");
    return JSON.parse(await readFile(join(output, "three-acts-pages.json"), "utf8"));
  };
  const first = await build("api", "services/");
  assert.equal(first.site, "agency/studio");
  assert.equal(first.source, "api");
  assert.equal(first.canonicalOrigin, "https://brand.example");
  assert.equal(first.titleTemplate, "%s · Studio");
  assert.deepEqual(first.routes, [{ ...route, path: "/" }, route]);
  assert.deepEqual((await build("api", "services/")).routes, first.routes);
  await render("work", `<head>${marker("/work")}</head>`);
  assert.deepEqual((await build("api", "work/")).routes, [{ ...route, path: "/" }, { ...route, path: "/work" }]);
  assert.equal((await build("draft", "work/")).source, "draft");
});

test("a page names what leads to it, and one that staff unpublished leaves the build in every language", async (t) => {
  const output = await mkdtemp(join(tmpdir(), "web-pages-"));
  t.after(() => rm(output, { recursive: true, force: true }));
  const dir = pathToFileURL(output + "/");
  const page = async (path: string, title: string, main: string, own = true) => {
    const defaults = Buffer.from(JSON.stringify({ path, title, description: "", titleTemplate: "%s · Studio" })).toString("base64url");
    await mkdir(join(output, path), { recursive: true });
    await writeFile(join(output, path, "index.html"), `<head><title>${title} · Studio</title><meta name="viewport" content="x"${own ? ` data-page-defaults="${defaults}"` : ""}></head>` +
      `<body><header><a href="/about">About</a><a hreflang="en" href="${path}">English</a></header><main id="main">${main}</main></body>`);
  };
  await page("/", "Home", '<a class="x" href="/prices/?from=home#top">Prices</a> <a href="https://elsewhere.example/prices">Theirs</a>');
  await page("/prices", "Prices", '<a href="/prices">This page</a>');
  await page("/about", "About", '<a href="https://studio.example/prices">Prices</a>');
  await page("/blog", "Journal", "");
  await page("/blog/one", "Bed &amp; breakfast", '<a href="/prices">Prices</a><a href="/prices">Again</a><a href="/blog/two">Two</a>', false);
  for (const path of ["/fr/about", "/fr/blog", "/fr/blog/one"]) await page(path, "Page", "");
  const write = async (offline: Set<string>) => {
    await writePageRoutes(dir, ["", "prices/", "about/", "blog/", "blog/one/"].map((pathname) => ({ pathname })), { CONTENT_SOURCE: "api" }, "https://studio.example", offline);
    return new Map(JSON.parse(await readFile(join(output, "three-acts-pages.json"), "utf8")).routes.map((route: { path: string }) => [route.path, route]));
  };
  const route = (path: string, title: string) => ({ path, title, description: "" });
  const all = await write(new Set());
  assert.deepEqual(all.get("/prices"), { ...route("/prices", "Prices"), linkCount: 3, linkedFrom: [
    { path: "/", title: "Home" }, { path: "/about", title: "About" }, { path: "/blog/one", title: "Bed & breakfast" }
  ] });
  assert.deepEqual(all.get("/about"), { ...route("/about", "About"), inMenu: true });

  const settings = [["/about", true], ["/blog", true], ["/", true], ["/prices", false]].map(([pagePath, offline]) => ({ values: { pagePath, offline } }));
  const offline = await offlinePaths({}, { collections: { "page-settings": settings } } as unknown as Parameters<typeof offlinePaths>[1]);
  assert.deepEqual([...offline], ["/about", "/blog"], "a website keeps its home page");
  const without = await write(offline);
  assert.equal(without.size, 4, "it stays listed, so that it can come back");
  assert.deepEqual(without.get("/about"), { ...route("/about", "About"), offline: true, inMenu: true });
  assert.deepEqual((without.get("/prices") as { linkedFrom: { path: string }[] }).linkedFrom.map(({ path }) => path), ["/", "/blog/one"]);
  await removeOfflinePages(dir, offline, ["fr"]);
  const there = (path: string) => access(join(output, path, "index.html")).then(() => true, () => false);
  assert.deepEqual(await Promise.all(["/", "/about", "/fr/about", "/blog", "/fr/blog", "/blog/one", "/fr/blog/one"].map(there)), [true, false, false, false, false, true, true]);
});
