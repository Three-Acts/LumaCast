import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import test from "node:test";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { RedirectRule } from "@three-acts/sdk/content";
import { inEveryLanguage } from "../src/content/languages";
import { previewProxy, siteRedirects, writeRedirectOutput } from "../src/content/redirects";
import { configureSiteCapabilities, defaultDemoCapabilities } from "../src/site-capabilities";

const site = "https://journal.example";
const pages = new Set(["/", "/blog", "/blog/current", "/shop/current", "/info"]);
function rule(sourcePath: string, targetUrl = "/blog/current", statusCode: RedirectRule["statusCode"] = 301): RedirectRule {
  return { sourcePath, targetUrl, statusCode, permanent: statusCode === 301 || statusCode === 308 };
}

test("an old slug redirects only once its replacement exists and its own page is gone", () => {
  const rules = [rule("blog/old", "/blog/new"), rule("/blog/old/", "/other", 302)];
  assert.equal(siteRedirects(rules, site, defaultDemoCapabilities, pages).size, 0);
  const published = new Set([...pages, "/blog/new"]);
  const output = siteRedirects(rules, site, defaultDemoCapabilities, published);
  assert.deepEqual([...output], [["/blog/old", { status: 301, destination: "/blog/new" }]]);
  published.add("/blog/old");
  assert.equal(siteRedirects(rules, site, defaultDemoCapabilities, published).size, 0);
});

test("valid chains, query strings and external URLs survive without cycles or incomplete destinations", () => {
  const result = siteRedirects([
    rule("blog/original", "/blog/second"), rule("blog/second", "/blog/current?ref=archive#intro"),
    rule("guide", "https://cdn.example/guide.pdf?lang=en", 302), rule("support", "/", 307),
    rule("legacy", "/info", 308), rule("loop", "/loop/?ref=loop"), rule("stale", "/absent"),
    rule("lead", "/a"), rule("a", "/b/"), rule("b", site + "/a"), rule("dead", "/stale"),
    rule("same", "http://journal.example/same"), rule("commerce", "/shop/current")
  ], site, configureSiteCapabilities([], "static"), pages);
  assert.deepEqual([...result], [
    ["/blog/original", { status: 301, destination: "/blog/second" }],
    ["/blog/second", { status: 301, destination: "/blog/current?ref=archive#intro" }],
    ["/guide", { status: 302, destination: "https://cdn.example/guide.pdf?lang=en" }],
    ["/support", { status: 307, destination: "/" }],
    ["/legacy", { status: 308, destination: "/info" }]
  ]);
});

test("literal retired paths cannot steal infrastructure, inject expressions or write unsafe headers", () => {
  const sources = ["/", "index.html", "/api/site/features", "/_astro/chunk.js", "/_vercel/a", "/.well-known/test",
    "robots.txt", "llms.txt", "sitemap.xml", "three-acts-publication.json", "three-acts-staging.json", "three-acts-pages.json", "three-acts-thumbnail.jpg",
    "a/../b", "a/%2e%2e/b", "//other", "/(?<path>.*)", "*", "?query", "a#b", "a:b", "a/%0a", "a\\b", "a%5Cb", "a%2Fb", "a%3Fb", "a%23b", "%zz", "%ff",
    "a?x=1?y=2", "a?x=1&x=2", "a?x=%0a", "robots.txt?x=1", "api?x=1", "blog/current", "blog/current/"];
  const destinations = ["//other", "javascript:alert(1)", "file:///etc/passwd", "https://person:password@host.test",
    "https://example.com/a\r\nSet-Cookie:x", "https://example.com/a%0D%0AHeader:x", "https://example.com/$1", "/\\example.com"];
  const rules = [
    ...sources.map(source => rule(source)),
    ...destinations.map((dest, index) => rule("unsafe-" + index, dest)),
    rule("invalid-status", "/info", 200 as 301)
  ];
  assert.equal(siteRedirects(rules, site, defaultDemoCapabilities, pages).size, 0);
});

test("literal index and html slugs remain independent from their clean URL aliases", () => {
  const rules = [
    rule("blog/index"), rule("legacy/index"), rule("legacy.html"), rule("blog/current.html"), rule("legacy", "/info"),
    rule("old", "/old/index"), rule("loop", "/loop.html"), rule("alias-a", "/alias-b.html"), rule("alias-b", "/alias-a"),
    rule("other", "/blog/index"), rule("article", "/blog/current/index.html")
  ];
  const redirects = siteRedirects(rules, site, defaultDemoCapabilities, pages);
  assert.deepEqual([...redirects.keys()], ["/blog/index", "/legacy/index", "/legacy.html", "/blog/current.html", "/legacy", "/other", "/article"]);
  assert.equal(redirects.get("/legacy")?.destination, "/info");
  assert.equal(redirects.get("/legacy/index")?.destination, "/blog/current");
  assert.equal(redirects.get("/other")?.destination, "/blog/index");
  assert.equal(redirects.get("/article")?.destination, "/blog/current/index.html");
  const live = new Set([...pages, "/blog/index", "/blog/current.html"]);
  const restored = siteRedirects(rules, site, defaultDemoCapabilities, live);
  assert.equal(restored.has("/blog/index"), false);
  assert.equal(restored.has("/blog/current.html"), false);
});

test("built directory-index filenames do not shadow an article named index or a literal .html slug", async t => {
  await mkdir(".astro", { recursive: true });
  const scratch = await mkdtemp(".astro/redirects-");
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const dir = join(scratch, "dist");
  for (const path of ["blog", "blog/index", "blog/story.html"]) {
    await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, path, "index.html"), path);
  }
  const rules = ["blog/index", "blog/story.html", "legacy/index.html"].map(source => rule(source, "/blog"));
  await writeRedirectOutput(pathToFileURL(dir + "/"), rules, site, defaultDemoCapabilities, { countries: ["FR", "BE", "FR"] });
  const config = JSON.parse(await readFile(join(scratch, ".vercel/output/config.json"), "utf8"));
  const countries = config.routes.splice(0, 2);
  assert.deepEqual(countries.map(({ has, headers, continue: goesOn }: Record<string, unknown>) => [has, headers, goesOn]), ["FR", "BE"].map((country) => [
    [{ type: "header", key: "x-vercel-ip-country", value: country }],
    { "Set-Cookie": `three-acts-country=${country}; Path=/; Max-Age=60; SameSite=Lax; Secure` }, true
  ]));
  for (const [path, page] of [["/", true], ["/fr/blog/v1.2", true], ["/apiary", true], ["/api/account/session", false], ["/_astro/a.js", false]] as const) {
    assert.equal(new RegExp(countries[0].src).test(path), page, path);
  }
  const match = (url: string) => config.routes.find(({ src }: { src: string }) => new RegExp(src).test(url));
  assert.equal(match("/blog"), undefined);
  assert.equal(match("/blog/index").dest, "/blog/index/index");
  assert.equal(match("/blog/story.html").dest, "/blog/story.html/index");
  assert.equal(match("/legacy/index.html").status, 301);
  assert.equal(match("/legacy"), undefined);
  assert.equal(match("/blog/index.html").status, 308);
});

test("a redirect takes one route however many languages it works in", async t => {
  await mkdir(".astro", { recursive: true });
  const scratch = await mkdtemp(".astro/redirects-");
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const languages = ["fr", "pt-BR"];
  const dir = join(scratch, "dist");
  for (const path of ["", "info", "fr", "fr/info", "pt-br", "pt-br/info", "fr/only"]) {
    await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, path, "index.html"), path);
  }
  const rules = inEveryLanguage([
    rule("old", "/info?ref=old#top"), rule("team", site + "/info"), rule("partner", "https://other.example/x"), rule("home", "/", 302), rule("some", "/only")
  ], languages, site);
  await writeRedirectOutput(pathToFileURL(dir + "/"), rules, site, defaultDemoCapabilities, {
    languages, moves: inEveryLanguage([{ sourcePath: "/blog/été", targetUrl: "/blog/ete" }], languages, site)
  });
  const { routes } = JSON.parse(await readFile(join(scratch, ".vercel/output/config.json"), "utf8")) as { routes: { src: string; headers: { Location: string } }[] };
  const open = (path: string) => {
    const route = routes.find(({ src }) => new RegExp(src).test(path));
    return route && path.replace(new RegExp(route.src), route.headers.Location);
  };
  for (const [path, expected] of [
    ["/old", "/info?ref=old#top"], ["/fr/old/", "/fr/info?ref=old#top"], ["/pt-br/old", "/pt-br/info?ref=old#top"], ["/de/old", undefined], ["/x/fr/old", undefined],
    ["/team", site + "/info"], ["/fr/team", "/fr/info"], ["/fr/partner", "https://other.example/x"], ["/home", "/"], ["/fr/home", "/fr"], ["/pt-br/home", "/pt-br"],
    ["/some", undefined], ["/fr/some", "/fr/only"], ["/fr/blog/%C3%A9t%C3%A9", "/fr/blog/ete"]
  ]) assert.equal(open(path!), expected, path);
  assert.equal(routes.filter(({ src }) => /old|partner/.test(src)).length, 2);
});

test("an old address with symbols redirects however a browser writes it, and one with a query only when that is there", async t => {
  await mkdir(".astro", { recursive: true });
  const scratch = await mkdtemp(".astro/redirects-");
  t.after(() => rm(scratch, { recursive: true, force: true }));
  const dir = join(scratch, "dist");
  for (const path of ["", "info", "shop/reën-jas-nuut", "fr", "fr/info", "fr/shop/reën-jas-nuut", "café"]) {
    await mkdir(join(dir, path), { recursive: true });
    await writeFile(join(dir, path, "index.html"), path);
  }
  const rules = inEveryLanguage([
    // As the SDK hands them over: percent codes in a path, and rules with a query as they were saved.
    rule("/shop/re%C3%ABn-jas", "/shop/reën-jas-nuut"), rule("/my%20page", "/info"), rule("/a,b+c(d)[e]&f!g'h", "/info"), rule("/100%25-off", "/info"), rule("/~jo", "/info"),
    rule("index.php", "/"), rule("index.php?p=12", "/info?from=12"), rule("index.php?lang=af&p=12", "/shop/reën-jas-nuut"), rule("?p=5", "/info"),
    rule("search?q=caf%20é", "/info"),
    // Encoded twice, it is another address than the page it leads to.
    rule("/caf%25C3%25A9", "/café"),
    // Too long for the host, so left out.
    rule("long?q=" + "é".repeat(250), "/info"),
    // Each of these would lead back to itself with its query.
    rule("?p=6", "/"), rule("info?x=1", "/info"), rule("round?x=1", "/about"), rule("about", "/round"), rule("round?y=1", "https://other.example/"),
    rule("x?b=1", "/x/index"), rule("x/index?a=1", "/info")
  ], ["fr"], site);
  await writeRedirectOutput(pathToFileURL(dir + "/"), rules, site, defaultDemoCapabilities, {
    languages: ["fr"], moves: [{ sourcePath: "/blog/été", targetUrl: "/info" }]
  });
  const proxy = (await previewProxy(pathToFileURL(dir + "/")))["^/"]!;
  const open = (url: string) => {
    let location: string | undefined;
    const response = { writeHead: (_: number, headers: { Location: string }) => { location = headers.Location; return { end() {} }; } };
    proxy.bypass!({ url, method: "GET" } as never, response as never, {} as never);
    return location;
  };
  const coat = "/shop/re%C3%ABn-jas-nuut";
  for (const [expected, ...urls] of [
    [coat, "/shop/re%C3%ABn-jas", "/shop/re%c3%abn-jas/", "/shop/reën-jas"], ["/fr" + coat, "/fr/shop/re%C3%ABn-jas"],
    [coat, "/shop/ree%CC%88n-jas"], ["/info", "/my%20page", "/my page"], ["/fr/info", "/fr/my%20page"],
    ["/info", "/a,b+c(d)[e]&f!g'h", "/a%2Cb%2Bc%28d%29%5Be%5D%26f%21g%27h", "/a%2cb%2bc(d)%5be%5d&f!g'h"],
    ["/info", "/100%25-off", "/100%-off"], ["/caf%C3%A9", "/caf%25C3%25A9"], [undefined, "/caf%C3%A9", "/café", "/long?q=" + "é".repeat(250), "/x?b=1"], ["/info", "/~jo", "/%7Ejo", "/%7ejo"], ["/info", "/blog/%C3%A9t%C3%A9", "/blog/%c3%a9t%c3%a9"],
    ["/", "/index.php", "/index.php?p=13", "/index.php?p=123"], ["/info?from=12", "/index.php?p=12", "/index.php?utm=x&p=12"],
    [coat, "/index.php?p=12&lang=af", "/index.php?lang=af&p=12&x=1"],
    ["/info", "/?p=5", "/?utm=x&p=5"], ["/fr/info", "/fr?p=5", "/fr/?p=5"], [undefined, "/", "/?p=55", "/?q=5", "/fr"],
    ["/info", "/search?q=caf%20%C3%A9", "/search?q=caf+%C3%A9"], [undefined, "/search", "/search?q=cafe", "/search?q=caf%20%C3%A9s"],
    [undefined, "/my-page", "/my+page", "/axb+c(d)[e]&f!g'h", "/?p=6", "/info?x=1", "/round?x=1", "/about"], ["https://other.example/", "/round?y=1"]
  ] as [string | undefined, ...string[]][]) for (const url of urls) assert.equal(open(url), expected, url);
});
