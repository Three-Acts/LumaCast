import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { extname, join, relative, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { runInNewContext } from "node:vm";
import type { CmsRecord } from "@three-acts/sdk/cms";
import { displayLocale } from "@three-acts/sdk/content";
import { launchChromium } from "../scripts/launch-chromium.mjs";
import demo from "../src/content/demo/published.json";
import { formerFaqPages, inEveryLanguage } from "../src/content/languages";
import { formatDate, formatMoney } from "../src/lib/format";
import { languageName, localPath, mostLanguages, pagePathname, textDirection } from "../src/lib/locale";

const execute = promisify(execFile);
const astro = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));
const project = fileURLToPath(new URL("..", import.meta.url));
const siteUrl = "https://brand.example";

test("an address gains a language once and gives it back", () => {
  for (const [path, french] of [
    ["/", "/fr"], ["/about", "/fr/about"], ["/?q=1", "/fr?q=1"], ["/#top", "/fr#top"], ["/blog/v1.2", "/fr/blog/v1.2"], ["/french", "/fr/french"]
  ]) {
    assert.equal(localPath(path, "fr"), french);
    assert.equal(localPath(french, "fr"), french);
    assert.equal(pagePathname(french, "fr"), path);
    assert.equal(localPath(path, ""), path);
  }
  assert.equal(localPath("/about", "pt-BR"), "/pt-br/about");
  assert.equal(localPath("/pt-br/about", "fr", ["fr", "pt-BR"]), "/pt-br/about", "an address that names another language leads there");
  // One address for every language, or not a page of this site.
  for (const path of ["https://other.example/about", "//other.example", "mailto:a@b.example", "#top", "/api/forms", "/_astro/a.js", "/brand/logo.svg", "/price-list.pdf?v=2"]) {
    assert.equal(localPath(path, "fr"), path);
  }
});

test("redirects lead to the same page in each language, and first translations keep their old address", () => {
  const rule = { sourcePath: "old", targetUrl: "/new", statusCode: 301 as const, permanent: true };
  const outside = { ...rule, sourcePath: "/partner", targetUrl: "https://other.example/x" };
  const pasted = { ...rule, sourcePath: "/team", targetUrl: `${siteUrl}/about?from=team` };
  const french = { ...rule, sourcePath: "/bonjour", targetUrl: "/fr/about" };
  assert.deepEqual(inEveryLanguage([french], ["fr", "de"], siteUrl).map(({ sourcePath, targetUrl }) => [sourcePath, targetUrl]),
    [["/bonjour", "/fr/about"], ["/fr/bonjour", "/fr/about"], ["/de/bonjour", "/fr/about"]]);
  assert.deepEqual(inEveryLanguage([rule, outside, pasted], ["fr"], siteUrl).map(({ sourcePath, targetUrl }) => [sourcePath, targetUrl]), [
    ["old", "/new"], ["/partner", "https://other.example/x"], ["/team", `${siteUrl}/about?from=team`],
    ["/fr/old", "/fr/new"], ["/fr/partner", "https://other.example/x"], ["/fr/team", "/fr/about?from=team"]
  ]);
  assert.deepEqual(formerFaqPages(["pt-BR"]).map(({ sourcePath, targetUrl }) => [sourcePath, targetUrl]), [["/faq/pt-BR", "/pt-br/faq"]]);
});

const script = await readFile(new URL("../src/lib/visitor-language.js", import.meta.url), "utf8");

type Visitor = {
  rules?: Record<string, { by: string; countries?: string[] }>; wants?: string[]; country?: string; languages?: string;
  back?: true; referrer?: string; path?: string; reading?: string; picked?: string; missing?: true; blocked?: true; userAgent?: string;
};

/** Runs the script as a page in the original language would. Returns the language someone is sent to and what is stored. */
function land({
  back, rules = {}, wants = ["en-US"], country = "", languages = "fr pt-BR ja", referrer = "", path = "/", reading, picked, missing, blocked, userAgent = "Mozilla/5.0"
}: Visitor) {
  const original = "en-US";
  let language = original;
  const stored = new Map<string, string>();
  if (reading !== undefined) stored.set("three-acts:language", reading);
  const refuse = () => { throw new Error("Storage is switched off."); };
  const session = blocked ? { getItem: refuse, setItem: refuse } : { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value) };
  const window: Record<string, unknown> = {
    sessionStorage: session, localStorage: { getItem: () => picked ?? null, setItem() {} }, addEventListener() {}
  };
  window.top = window;
  runInNewContext(script, {
    window, Intl, navigator: { languages: wants, userAgent }, performance: { getEntriesByType: () => [{ type: back ? "back_forward" : "navigate" }] },
    location: { origin: siteUrl, pathname: path, search: "", hash: "", replace: (to: string) => { language = to.split("/")[1]; } },
    document: {
      currentScript: { dataset: { original, languages, rules: JSON.stringify(rules), ...(missing && { missing: "" }) } }, documentElement: { lang: original },
      referrer, cookie: country && `session=x; three-acts-country=${country}`, addEventListener() {}
    }
  });
  return { language, stored };
}

test("each language's own rule decides who lands on it", () => {
  const countries = ["FR", "BE"];
  const cases: [string, Visitor, string][] = [
    ["the browser decides unless a language says otherwise", { wants: ["fr-CA", "en"] }, "fr"],
    ["another variety of the language is close enough", { wants: ["pt-PT"] }, "pt-br"],
    ["a different script is not", { wants: ["zh-Hant-TW"], languages: "zh-Hans" }, "en-US"],
    ["the first language they ask for wins", { wants: ["en-GB", "fr"] }, "en-US"],
    ["a language the site lacks is passed over", { wants: ["de", "ja", "en"] }, "ja"],
    ["an unreadable preference is skipped", { wants: ["*", "ja"] }, "ja"],
    ["the country counts whatever the browser says", { rules: { fr: { by: "country", countries } }, country: "BE" }, "fr"],
    ["and the browser alone does not", { rules: { fr: { by: "country", countries } }, wants: ["fr"] }, "en-US"],
    ["either: the browser is asked first", { rules: { fr: { by: "either", countries } }, wants: ["ja"], country: "FR" }, "ja"],
    ["either: then the country", { rules: { fr: { by: "either", countries } }, wants: ["de"], country: "FR" }, "fr"],
    ["either: abroad, the browser is enough", { rules: { fr: { by: "either", countries } }, wants: ["fr"], country: "" }, "fr"],
    ["both: the two together", { rules: { fr: { by: "both", countries } }, wants: ["fr"], country: "FR" }, "fr"],
    ["both: the browser elsewhere", { rules: { fr: { by: "both", countries } }, wants: ["fr", "en"] }, "en-US"],
    ["both: the country with another browser", { rules: { fr: { by: "both", countries } }, wants: ["en"], country: "FR" }, "en-US"],
    ["never", { rules: { fr: { by: "never" } }, wants: ["fr"], country: "FR" }, "en-US"]
  ];
  for (const [name, visitor, expected] of cases) assert.equal(land(visitor).language, expected, name);
});

test("two languages that share a country go to whoever speaks them, then to the first", () => {
  const swiss = { by: "country", countries: ["CH"] };
  const visitor = { rules: { de: swiss, fr: swiss, it: swiss }, languages: "de fr it", country: "CH" };
  assert.equal(land({ ...visitor, wants: ["fr-CH", "de"] }).language, "fr");
  assert.equal(land({ ...visitor, wants: ["en"] }).language, "de");
});

test("a link in one language is not a choice, and a choice is kept", () => {
  const inside = `${siteUrl}/fr/about`;
  const cases: [string, Visitor, string][] = [
    ["after a shared French link, an English speaker still gets English pages", { reading: "fr" }, "en-US"],
    ["also from a search engine", { reading: "fr", referrer: "https://search.example/" }, "en-US"],
    ["an earlier choice beats a link that was only read", { reading: "fr", picked: "en-US", wants: ["fr"] }, "en-US"],
    ["a choice beats the browser", { picked: "ja", wants: ["fr"] }, "ja"],
    ["a choice of a language that was removed is forgotten", { picked: "de", wants: ["fr"] }, "fr"],
    ["paying in French ends in French", { reading: "fr", path: "/checkout/complete", referrer: "https://pay.example/" }, "fr"],
    ["whatever was chosen before", { reading: "fr", picked: "en-US", path: "/checkout/complete" }, "fr"],
    ["a link inside the website stays in its language", { reading: "en-US", referrer: inside, wants: ["fr"] }, "en-US"],
    ["also in a new tab, which remembers nothing", { referrer: inside, wants: ["fr"] }, "en-US"],
    ["and without storage", { referrer: inside, wants: ["fr"], blocked: true }, "en-US"],
    ["without storage, someone arriving is still matched", { wants: ["fr"], blocked: true }, "fr"],
    ["going back to a page shows it as it was", { back: true, reading: "fr", referrer: `${siteUrl}/`, wants: ["fr"] }, "en-US"],
    ["leaving an unknown address continues in the language being read", { reading: "fr", referrer: `${siteUrl}/fr/nope` }, "fr"],
    ["or starts in the visitor's own", { reading: "", referrer: `${siteUrl}/nope`, wants: ["fr"] }, "fr"],
    ["the page for an unknown address never moves", { missing: true, wants: ["fr"] }, "en-US"],
    ["a crawler is never moved", { wants: ["fr"], userAgent: "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)" }, "en-US"]
  ];
  for (const [name, visitor, expected] of cases) assert.equal(land(visitor).language, expected, name);
  assert.deepEqual([...land({ missing: true }).stored], [["three-acts:language", ""]], "the next page then treats them as arriving");
  assert.deepEqual([...land({ missing: true, reading: "fr" }).stored], [["three-acts:language", "fr"]]);
});

test("a move to another language keeps where the visitor came from, for analytics", () => {
  const { stored } = land({ wants: ["fr"], referrer: "https://news.example/story" });
  assert.deepEqual([...stored], [["three-acts:arrived-from", "https://news.example/story"]]);
  assert.deepEqual([...land({ wants: ["en"], referrer: "https://news.example/story" }).stored], [["three-acts:language", "en-US"]]);
});

test("a page runs the way its language is written", () => {
  assert.deepEqual(["en-US", "fr", "ja", "ar", "he", "fa", "ur"].map(textDirection), ["ltr", "ltr", "ltr", "rtl", "rtl", "rtl", "rtl"]);
});

test("a list counts as translated once most of its items are", () => {
  assert.deepEqual(mostLanguages([{ languages: ["fr", "de"] }, { languages: ["fr"] }, {}]), ["fr"]);
  assert.deepEqual(mostLanguages([{ languages: ["fr"] }, {}]), []);
  assert.deepEqual(mostLanguages([]), []);
  assert.equal(languageName("fr"), "Français");
  assert.equal(languageName("en-US", ["en-US", "pt-BR"]), "English");
  assert.equal(languageName("pt-BR", ["pt-BR", "pt-PT"]), "Português (Brasil)");
});

test("a site's full display language controls dates and currency labels independently of settlement", () => {
  for (const tag of ["en_US", "en_ZA", "zh_Hant_TW", "zh-Hant-TW"]) {
    const locale = displayLocale(tag);
    assert.equal(locale, tag.replaceAll("_", "-"));
    assert.equal(formatDate("2026-09-25T00:01:00Z", locale), new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" }).format(Date.UTC(2026, 8, 25)));
    for (const currency of ["USD", "ZAR"]) {
      assert.equal(formatMoney(245.35, currency, locale), new Intl.NumberFormat(locale, { style: "currency", currency }).format(245.35));
    }
  }
  assert.equal(formatDate("2026-09-25T00:01:00Z", "en-ZA"), "25 September 2026");
});

// The demo website in English, French and Brazilian Portuguese, with every feature on.
const collections = structuredClone(demo.collections) as unknown as Record<string, CmsRecord[]>;
const translate = (record: CmsRecord, translations: Record<string, Record<string, string>>) => {
  record.values.translations = JSON.stringify(translations);
};
const [article, untranslated] = collections.articles!;
translate(article!, { fr: { title: "Les articles, champ par champ", body: "Le texte français.", excerpt: "En bref.", seoTitle: "Titre de recherche" } });
article!.values.previousSlugs = JSON.stringify(["an-old-address"]);
const [originalQuestion, ...questions] = collections.faqs!;
for (const { values, ...faq } of questions) {
  translate({ values, ...faq }, { fr: { question: `FR ${values.question}`, answer: `FR ${values.answer}` } });
}
const settings = collections["site-settings"]![0]!.values;
Object.assign(settings, { languages: "fr, pt-BR", languagePicker: true, languageRules: '{"pt-BR":{"by":"country","countries":["BR","PT"]}}' });
translate(collections["site-settings"]![0]!, { fr: { defaultMetaDescription: "Un site en français." } });
// A business in Johannesburg typed 1 February 2027, 00:30: still January in UTC.
settings.timeZone = "Africa/Johannesburg";
untranslated!.values.publishedAt = "2027-01-31T22:30:00.000Z";
const about = collections["page-settings"]!.find(({ values }) => values.pagePath === "/about")!;
translate(about, { fr: { metaTitle: "À propos de nous" } });
for (const { values } of collections["page-settings"]!) values.canonicalUrl = "";

const listen = (server: Server) => new Promise<string>((resolve) => server.listen(0, "127.0.0.1", () => {
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  resolve(`http://127.0.0.1:${address.port}`);
}));

test("every language is a complete website of its own", { timeout: 300_000 }, async (context) => {
  const api = createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const collection = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(pathname)?.[1];
    const records = (collections[collection ?? ""] ?? []).map((record) => ({ ...record, publishStatus: "published" }));
    const data = {
      "/api/site/features": { features: ["analytics", "auth", "commerce", "forms", "order-history"] },
      "/api/site/media": { site: "test/main", files: {} },
      "/api/content/redirects": { redirects: [] }
    }[pathname] ?? (collection && { records, total: records.length });
    response.writeHead(data ? 200 : 404, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: Boolean(data), data }));
  });
  const apiOrigin = await listen(api);
  context.after(() => api.close());
  const scratch = join(project, ".astro");
  await mkdir(scratch, { recursive: true });
  const sandbox = await mkdtemp(join(scratch, "languages-"));
  context.after(() => rm(sandbox, { recursive: true, force: true }));
  const outDir = join(sandbox, "dist");
  await execute(process.execPath, [astro, "build", "--outDir", outDir], {
    cwd: project, timeout: 200_000, maxBuffer: 8 * 1024 * 1024,
    env: {
      ...process.env, ASTRO_TELEMETRY_DISABLED: "1", CONTENT_SOURCE: "api", CONTENT_API_ORIGIN: apiOrigin, API_ORIGIN: apiOrigin,
      SITE_FEATURES: "analytics,auth,commerce,forms,order-history", SITE_PRESET: "", PUBLIC_API_URL: "", PUBLIC_WORKSPACE: "test", PUBLIC_SITE: "main",
      PUBLIC_MEDIA_ORIGIN: "https://media.brand.example", VITE_SITE_URL: siteUrl, VERCEL_ENV: "", SITE_LANGUAGE: ""
    }
  });
  const files = (await readdir(outDir, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
    .map((entry) => relative(outDir, join(entry.parentPath, entry.name)).split(sep).join("/"));
  const read = (path: string) => readFile(join(outDir, path), "utf8");
  const pagesIn = (folder: string) => files.filter((file) => file.startsWith(folder) && file.endsWith("index.html")).map((file) => file.slice(folder.length)).sort();

  await context.test("each has the same pages, sharing one copy of scripts and site files", () => {
    const original = pagesIn("").filter((file) => !/^(?:fr|pt-br)\//.test(file));
    assert.deepEqual(pagesIn("fr/"), original);
    assert.deepEqual(pagesIn("pt-br/"), original);
    assert.deepEqual(files.filter((file) => /^(?:fr|pt-br)\//.test(file) && !file.endsWith("index.html")), []);
    for (const file of ["404.html", "sitemap.xml", "robots.txt", "llms.txt"]) assert.ok(files.includes(file), file);
  });

  await context.test("no link leaves the visitor's language except the switcher", async () => {
    const leaving = new Set<string>();
    const missing = new Set<string>();
    for (const file of pagesIn("fr/")) {
      const html = (await read(`fr/${file}`)).replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "");
      for (const [tag, href] of html.matchAll(/<a\b[^>]*?\shref="(\/(?!\/|api\/)[^"]*)"[^>]*>/g)) {
        const path = href!.split(/[?#]/)[0]!;
        if (!tag.includes("data-language=") && !/^\/fr(?:\/|$)/.test(path)) leaving.add(`${file} -> ${href}`);
        if (!files.includes(`${path.slice(1)}/index.html`.replace(/^\//, ""))) missing.add(`${file} -> ${href}`);
      }
    }
    assert.deepEqual([...leaving], []);
    assert.deepEqual([...missing], []);
  });

  const canonical = (html: string) => /<link rel="canonical" href="([^"]+)"/.exec(html)?.[1];
  const alternates = (html: string) => Object.fromEntries([...html.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)"/g)].map(([, tag, url]) => [tag, url]));

  await context.test("search engines get each translated page at its own address, and the original for the rest", async () => {
    const path = `/blog/${article!.values.slug}`;
    const versions = { "en-US": siteUrl + path, fr: `${siteUrl}/fr${path}`, "x-default": siteUrl + path };
    const [english, french, portuguese] = await Promise.all(["", "fr/", "pt-br/"].map((folder) => read(`${folder}${path.slice(1)}/index.html`)));
    for (const html of [english!, french!, portuguese!]) assert.deepEqual(alternates(html), versions);
    assert.equal(canonical(english!), versions["en-US"]);
    assert.equal(canonical(french!), versions.fr);
    assert.equal(canonical(portuguese!), versions["en-US"]);
    assert.match(english!, /<html lang="en-US" dir="ltr"/);
    assert.match(french!, /<html lang="fr"/);
    assert.match(french!, /<title>Titre de recherche/);
    assert.match(french!, /Le texte français\./);
    assert.ok(french!.includes(`property="og:url" content="${versions.fr}"`));
    assert.ok(french!.includes(`"mainEntityOfPage":{"@type":"WebPage","@id":"${versions.fr}"`) || french!.includes(`"mainEntityOfPage":"${versions.fr}"`));
    // Portuguese has not been written, so the page is announced and indexed as the original.
    assert.match(portuguese!, /<main id="main-content" class="flex-1" lang="en-US" dir="ltr"/);
    assert.doesNotMatch(french!, /<main id="main-content" class="flex-1" lang=/);

    const other = await read(`fr/blog/${untranslated!.values.slug}/index.html`);
    assert.equal(canonical(other), `${siteUrl}/blog/${untranslated!.values.slug}`);
    assert.deepEqual(alternates(other), {});

    const sitemap = await read("sitemap.xml");
    assert.ok(sitemap.includes(`<loc>${versions.fr}</loc>`));
    assert.ok(sitemap.includes(`<loc>${siteUrl}/fr/faq</loc>`));
    assert.doesNotMatch(sitemap, /\/pt-br|\/fr<|\/fr\/about/);
    assert.equal(new Set(sitemap.match(/<loc>[^<]+/g)).size, sitemap.match(/<loc>/g)?.length);
  });

  await context.test("words, design and page settings change with the language, and an untranslated answer is labelled", async () => {
    const faq = await read("fr/faq/index.html");
    assert.match(faq, /<h1[^>]*>Questions fréquentes/);
    assert.ok(faq.includes(`FR ${questions[0]!.values.question}`.replaceAll("'", "&#x27;")));
    assert.ok(faq.includes(`>Anglais</span><span lang="en-US" dir="auto">${String(originalQuestion!.values.question).slice(0, 12)}`));
    assert.match(await read("faq/index.html"), /<h1[^>]*>Frequently asked questions/);
    assert.match(await read("fr/about/index.html"), /<title>À propos de nous/);
    assert.match(await read("fr/index.html"), /Un site en français\./);
    assert.match(await read("fr/about/index.html"), /<a href="\/fr\/about" aria-current="page"/);
  });

  await context.test("a date is the one typed in Source, on the page and for search engines", async () => {
    const html = await read(`blog/${untranslated!.values.slug}/index.html`);
    assert.match(html, /<html [^>]*data-time-zone="Africa\/Johannesburg"/);
    assert.ok(html.includes("February 1, 2027") && !html.includes("January 31, 2027"));
    assert.ok(html.includes('"datePublished":"2027-02-01T00:30:00+02:00"'));
    assert.ok((await read(`fr/blog/${untranslated!.values.slug}/index.html`)).includes("1 février 2027"));
  });

  await context.test("an old article address leads to the article in the same language", async () => {
    const target = `/blog/${article!.values.slug}`;
    assert.ok((await read("blog/an-old-address/index.html")).includes(`content="0;url=${target}"`));
    assert.ok((await read("fr/blog/an-old-address/index.html")).includes(`content="0;url=/fr${target}"`));
  });

  await context.test("a new visitor lands in their language on any page, and a choice is kept", async (t) => {
    const browser = await launchChromium();
    t.after(() => browser.close());
    const site = createServer(async (request, response) => {
      const path = decodeURIComponent(new URL(request.url ?? "/", "http://localhost").pathname).replace(/^\/|\/$/g, "");
      const file = extname(path) ? path : join(path, "index.html");
      const body = await readFile(join(outDir, file)).catch(() => null);
      const type = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css" }[extname(file)] ?? "application/octet-stream";
      if (body) response.writeHead(200, { "Content-Type": type }).end(body);
      else response.writeHead(404, { "Content-Type": "text/html" }).end(await read("404.html"));
    });
    const origin = await listen(site);
    t.after(() => { site.closeAllConnections(); site.close(); });

    const visit = async (locale: string, person = true) => {
      const visitor = await browser.newContext({ locale });
      // Automated browsers count as crawlers, which always get the address they asked for.
      if (person) await visitor.addInitScript({ content: 'Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false })' });
      await visitor.route((url) => url.origin !== origin, (route) => route.abort());
      const page = await visitor.newPage();
      const open = async (path: string, referer?: string) => {
        await page.goto(origin + path, { waitUntil: "load", referer });
        return page.evaluate(() => location.pathname + location.search + location.hash);
      };
      return { page, visitor, open };
    };

    const french = await visit("fr-CA");
    assert.equal(await french.open("/faq?utm_source=news#general", "https://news.example/story"), "/fr/faq?utm_source=news#general");
    assert.equal(await french.open("/about", "https://mail.example/"), "/fr/about");
    await french.page.locator("details[data-menu] summary").first().click();
    await french.page.getByRole("link", { name: "English" }).first().click();
    await french.page.waitForURL(origin + "/about");
    assert.equal(await french.open("/faq"), "/faq", "a choice beats the browser's language");
    const later = await french.visitor.newPage();
    await later.goto(origin + "/faq");
    assert.equal(new URL(later.url()).pathname, "/faq", "and is remembered in the next tab");

    const brazilian = await visit("en-US");
    await brazilian.visitor.addCookies([{ name: "three-acts-country", value: "BR", url: origin }]);
    assert.equal(await brazilian.open("/"), "/pt-br", "the host says which country this is");
    assert.equal(await (await visit("pt-BR")).open("/faq"), "/faq", "Portuguese goes by country only");
    assert.equal(await (await visit("de")).open("/faq"), "/faq");
    assert.equal(await (await visit("fr", false)).open("/faq"), "/faq", "a crawler gets what it asked for");
    const british = await visit("en-GB");
    assert.equal(await british.open("/fr/faq"), "/fr/faq", "a link to a language is respected");
    assert.equal(await british.open("/about"), "/about", "and doesn't decide the next visit");
    await british.page.getByRole("link", { name: "FAQ" }).first().click();
    await british.page.waitForURL(origin + "/faq");
    await british.open("/fr/about");
    await british.page.goBack();
    assert.equal(new URL(british.page.url()).pathname, "/faq", "nor the page they go back to");
    await british.page.locator("details[data-menu] summary").first().click();
    const [tab] = await Promise.all([british.visitor.waitForEvent("page"), british.page.getByRole("link", { name: "Français" }).first().click({ button: "middle" })]);
    await tab.waitForURL(origin + "/fr/faq");
    await tab.getByRole("link", { name: "Agencies" }).first().click();
    await tab.waitForURL(origin + "/fr/agencies");
    await british.page.getByRole("link", { name: "Agencies" }).first().click();
    await british.page.waitForURL(origin + "/agencies");
    await tab.locator("details[data-menu] summary").first().click();
    const [back] = await Promise.all([british.visitor.waitForEvent("page"), tab.getByRole("link", { name: "English" }).first().click({ button: "middle" })]);
    await back.waitForLoadState();
    assert.equal(new URL(back.url()).pathname, "/agencies", "a language opened in a new tab stays there");
    await Promise.all([tab.close(), back.close()]);
    await british.open("/checkout/complete?attempt=paid#receipt");
    await british.page.locator("details[data-menu] summary").first().click();
    await british.page.getByRole("link", { name: "Français" }).first().click();
    await british.page.waitForURL(origin + "/fr/checkout/complete?attempt=paid#receipt");

    const lost = await visit("fr");
    assert.equal(await lost.open("/no-such-page"), "/no-such-page");
    await lost.page.getByRole("link", { name: "FAQ" }).first().click();
    await lost.page.waitForURL(origin + "/fr/faq");
  });

  await context.test("a date loaded in the browser is on the site's clock too, wherever the visitor is", async (t) => {
    const browser = await launchChromium();
    t.after(() => browser.close());
    const product = collections.products!.find(({ values }) => files.includes(`shop/${values.slug}/index.html`))!;
    const page = await (await browser.newContext({ locale: "en-US", timezoneId: "America/Los_Angeles" })).newPage();
    const review = { id: "r1", productSlug: product.values.slug, title: "Good", customerName: "Lerato", rating: 5, body: "Arrived early.", verifiedPurchase: false, submittedAt: "2027-01-31T22:30:00.000Z" };
    await page.route("**/*", async (route) => {
      const { hostname, pathname } = new URL(route.request().url());
      if (hostname !== "brand.example") return route.abort();
      if (pathname.endsWith("/reviews")) return route.fulfill({ json: { ok: true, data: { reviews: [review] } } });
      const body = await readFile(join(outDir, extname(pathname) ? pathname : join(pathname, "index.html"))).catch(() => null);
      return body ? route.fulfill({ body, contentType: { ".js": "text/javascript", ".css": "text/css" }[extname(pathname)] ?? "text/html" }) : route.fulfill({ status: 404 });
    });
    await page.goto(`${siteUrl}/shop/${product.values.slug}`);
    await page.locator("#reviews").scrollIntoViewIfNeeded();
    await page.getByText("Lerato · February 1, 2027").waitFor({ timeout: 10_000 });
  });

  await context.test("without a language picker there is no menu, and visitors are still matched", async () => {
    assert.match(await read("404.html"), /data-missing/, "an unknown address is the same page in every language");
    assert.doesNotMatch(await read("faq/index.html"), /data-missing/);
    assert.match(await read("faq/index.html"), /data-rules="[^"]*country/);
  });
});
