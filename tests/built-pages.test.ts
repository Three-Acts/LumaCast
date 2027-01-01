import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, relative, sep } from "node:path";
import test, { type TestContext } from "node:test";
import type { Page } from "playwright-core";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { CmsRecord } from "@three-acts/sdk/cms";
import { toProduct } from "@three-acts/sdk/commerce";
import { launchChromium } from "../scripts/launch-chromium.mjs";
import { fullCartMessage } from "../src/components/checkout/cart-limits";
import { formatMoney } from "../src/lib/format";
import demo from "../src/content/demo/published.json";

const execute = promisify(execFile);
const astro = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));
const project = fileURLToPath(new URL("..", import.meta.url));
const siteUrl = "https://brand.example";
const features = ["analytics", "auth", "commerce", "forms", "order-history"];

type Values = Record<string, unknown>;
const collections = structuredClone(demo.collections) as unknown as Record<string, { id: string; values: Values }[]>;

/** Publish a copy of the first record with some values replaced, as content saved before the API checked slugs. */
function add(collection: string, id: string, values: Values) {
  const [first] = collections[collection]!;
  collections[collection]!.unshift({ ...first!, id, values: { ...first!.values, ...values } });
}

// Not the template's footer categories: a site may rename or drop the ones the footer was designed with.
for (const [collection, records, from, to] of [
  ["product-categories", "products", "themes", "looks"], ["article-categories", "articles", "guides", "how-to"]
] as const) {
  for (const { values } of collections[collection]!) if (values.slug === from) Object.assign(values, { slug: to, name: `Renamed ${to}` });
  for (const { values } of collections[records]!) if (values.category === from) values.category = to;
}

// Only what can't be a single address segment: the API's rule for a slug.
const unroutable = [
  ["articles", "Articles", "title", "a/b"],
  ["articles", "Articles", "title", "a\\b"],
  ["articles", "Articles", "title", "."],
  ["articles", "Articles", "title", "../about"],
  ["articles", "Articles", "title", "what?"],
  ["articles", "Articles", "title", "c#-tips"],
  ["articles", "Articles", "title", "100%-sure"],
  ["articles", "Articles", "title", "line\nbreak"],
  ["articles", "Articles", "title", "x".repeat(300)],
  ["authors", "Authors", "name", "jane/doe"],
  ["article-categories", "Article categories", "name", "news/2026"],
  ["products", "Products", "title", "kits/starter"],
  ["product-categories", "Product categories", "name", ".."]
] as const;

// Published today and reachable today, however unusual: each must keep its page.
const unusual = [
  "hello world", "a,b", "l’amour", "Summer Sale!", "cafe\u0301-cre\u0300me", "हिन्दी-लेख", "ภาษาไทย-บทความ",
  "trailing.", ".hidden", "slash-after/", "/slash-before", "//slashes-around/", "a&b=c+d", "it's (new) [draft]", "50*off:$1;@home", "\"quoted\" <tag> {x}|^`", "index", "page.html"
];
const collectionPaths = {
  articles: "blog", authors: "authors", "article-categories": "blog/category",
  products: "shop", "product-categories": "shop/category"
} as const;

unroutable.forEach(([collection, , titleField, slug], index) => {
  add(collection, `unroutable-${index}`, { [titleField]: `Unroutable ${index}`, slug, featured: true });
});
unusual.forEach((slug, index) => {
  for (const collection of Object.keys(collectionPaths)) {
    const field = collection === "articles" || collection === "products" ? "title" : "name";
    add(collection, `unusual-${collection}-${index}`, {
      [field]: `Unusual ${collection} ${index}`, slug, featured: true,
      // An old address the redirect planner accepts, beside one it can't point at.
      ...(collection === "articles" ? { previousSlugs: JSON.stringify([`old-unusual-${index}`]) } : {})
    });
  }
});
// Two records at one address. Each pair is listed with the winner second, so order can't decide.
const collisions = [["shared/", "shared"], ["/twin/", "/twin"]] as const;
collisions.forEach(([loser, winner], index) => {
  for (const collection of Object.keys(collectionPaths)) {
    const field = collection === "articles" || collection === "products" ? "title" : "name";
    add(collection, `winner-${collection}-${index}`, { [field]: `Keeps ${collection} ${index}`, slug: winner, featured: true, previousSlugs: "[]" });
    add(collection, `loser-${collection}-${index}`, {
      [field]: `Loses ${collection} ${index}`, slug: loser, featured: true,
      ...(collection === "articles" ? { previousSlugs: JSON.stringify([`old-loser-${index}`]) } : {})
    });
  }
});
// An old address that would now cover another article's page.
add("articles", "covered", { title: "Covered page", slug: "covered/", previousSlugs: "[]" });
add("articles", "covering", { title: "Covering redirect", slug: "covering", previousSlugs: JSON.stringify(["covered"]) });
// A routable address that needs encoding, and an old address that cannot be redirected.
add("articles", "encoded", { title: "Café notes", slug: "café-notes", previousSlugs: JSON.stringify(["old/address", "cafe-notes"]) });
// A canonical address saved through the API that is not an address.
const about = collections["page-settings"]!.find((row) => row.values.pagePath === "/about")!;
about.values.canonicalUrl = "javascript:alert(1)";
// One saved with a stray space around an otherwise good address.
const contact = collections["page-settings"]!.find((row) => row.values.pagePath === "/contact")!;
contact.values.canonicalUrl = "https://other.example/contact ";
for (const row of collections["page-settings"]!) if (row !== about && row !== contact) row.values.canonicalUrl = "";

function serve() {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const collection = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(pathname)?.[1];
    let data: unknown;
    if (pathname === "/api/site/features") data = { features };
    else if (pathname === "/api/site/media") data = { site: "test/main", files: {} };
    else if (pathname === "/api/content/redirects") data = { redirects: [] };
    else if (collection) {
      const records = (collections[collection] ?? []).map((record) => ({ ...record, publishStatus: "published" }) as unknown as CmsRecord);
      data = { records, total: records.length };
    }
    if (data === undefined) response.writeHead(404).end();
    else response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true, data }));
  });
}

/** Wait for what is on screen to have been drawn. */
const painted = (page: Page) => page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => setTimeout(done, 150))));

async function htmlFiles(dir: string) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && entry.name.endsWith(".html")).map((entry) => join(entry.parentPath, entry.name));
}

test("every built page stays usable with published content that predates today's checks", { timeout: 400_000 }, async (context) => {
  const api = serve();
  await new Promise<void>((resolve) => api.listen(0, "127.0.0.1", resolve));
  context.after(() => new Promise<void>((resolve) => api.close(() => resolve())));
  const address = api.address();
  assert.ok(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  const scratch = join(project, ".astro");
  await mkdir(scratch, { recursive: true });
  const sandbox = await mkdtemp(join(scratch, "built-pages-"));
  context.after(() => rm(sandbox, { recursive: true, force: true }));
  const outDir = join(sandbox, "dist");

  const build = (into: string, extra: Record<string, string> = {}) => execute(process.execPath, [astro, "build", "--outDir", into], {
    cwd: project, timeout: 90_000, maxBuffer: 8 * 1024 * 1024,
    env: {
      ...process.env, ASTRO_TELEMETRY_DISABLED: "1", CONTENT_SOURCE: "api", CONTENT_API_ORIGIN: origin, API_ORIGIN: origin,
      SITE_FEATURES: features.join(","), SITE_PRESET: "", PUBLIC_API_URL: "", PUBLIC_WORKSPACE: "test", PUBLIC_SITE: "main",
      PUBLIC_MEDIA_ORIGIN: "https://media.brand.example", VITE_SITE_URL: siteUrl, VERCEL_ENV: "", PUBLIC_CONTACT_FORM_ID: "", PUBLIC_INQUIRY_BRIEFS: "1", ...extra
    }
  });
  const { stdout, stderr } = await build(outDir);
  const log = stdout + stderr;
  const files = await htmlFiles(outDir);
  const pages = await Promise.all(files.map(async (file) => ({
    path: relative(outDir, file).split(sep).join("/"), html: await readFile(file, "utf8")
  })));
  const sitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
  const llms = await readFile(join(outDir, "llms.txt"), "utf8");

  await context.test("an unroutable record is skipped, left out of links and named in a warning", () => {
    for (const [index, [, label, , slug]] of unroutable.entries()) {
      const warning = `${label}: “Unroutable ${index}” has the slug ${JSON.stringify(slug)}`;
      assert.equal(log.split(warning).length - 1, 1, `Expected one warning: ${warning}\n${log}`);
      for (const { path, html } of pages) assert.ok(!html.includes(`>Unroutable ${index}<`), `${path} lists Unroutable ${index}`);
      assert.ok(!llms.includes(`Unroutable ${index}`), `llms.txt lists Unroutable ${index}`);
    }
    for (const bad of ["what?", "what%3F", "c%23", "c#", "kits", "jane", "news/2026", "a/b"]) assert.ok(!sitemap.includes(bad), bad);
  });

  await context.test("an address that needs encoding is encoded in the canonical URL and sitemap", () => {
    const encoded = `${siteUrl}/blog/caf%C3%A9-notes`;
    const page = pages.find(({ path }) => path === "blog/café-notes/index.html");
    assert.ok(page, "The article page was not built.");
    assert.ok(page.html.includes(`<link rel="canonical" href="${encoded}"`));
    assert.ok(sitemap.includes(`<loc>${encoded}</loc>`));
    assert.ok(llms.includes(`(${encoded})`));
    assert.ok(pages.some(({ path }) => path === "blog/cafe-notes/index.html"), "The usable old address no longer redirects.");
  });

  const decode = (value: string) => value.replaceAll("&amp;", "&").replaceAll("&quot;", "\"").replaceAll("&#34;", "\"")
    .replaceAll("&#39;", "'").replaceAll("&#x27;", "'").replaceAll("&apos;", "'").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
  const built = new Set((await readdir(outDir, { recursive: true })).map((path) => path.split(sep).join("/")));
  /** Follow an address as a browser and a static host would. */
  const opens = (href: string) => {
    const path = decodeURIComponent(new URL(href, siteUrl).pathname).slice(1).replace(/\/$/, "");
    return built.has(path && `${path}/index.html` || "index.html") || (path.includes(".") && built.has(path));
  };

  await context.test("every unusual but usable slug keeps its page, and its addresses open it", () => {
    for (const [index, slug] of unusual.entries()) {
      for (const [collection, prefix] of Object.entries(collectionPaths)) {
        const name = `Unusual ${collection} ${index}`;
        const file = `${prefix}/${slug.replace(/^\/+|\/+$/g, "").normalize("NFC")}/index.html`;
        const page = pages.find(({ path }) => path.normalize("NFC") === file);
        assert.ok(page, `${collection} ${JSON.stringify(slug)} has no page`);
        const canonical = /<link rel="canonical" href="([^"]+)"/.exec(page.html)?.[1];
        assert.ok(canonical, file);
        assert.equal(decodeURIComponent(new URL(decode(canonical)).pathname).slice(1), file.slice(0, -"/index.html".length), name);
        assert.ok(decode(sitemap).includes(`<loc>${decode(canonical)}</loc>`), `${name} is missing from the sitemap`);
        const feed = decode(canonical).replaceAll("(", "%28").replaceAll(")", "%29");
        assert.ok(llms.includes(`](${feed})`), `${name} is missing from llms.txt`);
      }
    }
  });

  await context.test("no page, sitemap or feed links to a page that was not built", () => {
    const broken = new Set<string>();
    for (const { path, html } of pages) {
      const markup = html.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, "");
      for (const [, href] of markup.matchAll(/<a\b[^>]*?\shref="(\/(?!\/|api\/)[^"]*)"/g)) {
        if (!opens(decode(href!))) broken.add(`${path} -> ${href}`);
      }
    }
    for (const [, url] of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) if (!opens(decode(url!))) broken.add(`sitemap -> ${url}`);
    for (const [, url] of llms.matchAll(/\]\((https:\/\/brand\.example[^)\s]*)\)/g)) if (!opens(url!)) broken.add(`llms.txt -> ${url}`);
    assert.deepEqual([...broken].slice(0, 20), []);
  });

  await context.test("the footer links to this site's categories, not only the template's", () => {
    const footer = /<footer[\s\S]*<\/footer>/.exec(pages.find(({ path }) => path === "about/index.html")!.html)![0];
    assert.ok(footer.includes('href="/shop/category/apps"'));
    // A slot whose category went takes another published one.
    assert.equal(footer.match(/href="\/shop\/category\//g)?.length, 8);
    for (const href of ["/shop/category/themes", "/blog/category/guides"]) assert.ok(!footer.includes(`href="${href}"`), href);
  });

  await context.test("an article the redirect planner refuses keeps its page and only loses the redirect", () => {
    for (const [index, slug] of unusual.entries()) {
      const planned = /^[\p{L}\p{N}_~-][\p{L}\p{N}._~-]*$/u.test(slug);
      assert.equal(built.has(`blog/old-unusual-${index}/index.html`), planned, slug);
      assert.equal(log.includes(`“Unusual articles ${index}” had the address`), !planned, slug);
    }
  });

  await context.test("records that share an address get one page, chosen the same way every time", () => {
    for (const [index, [, winner]] of collisions.entries()) {
      for (const [collection, prefix] of Object.entries(collectionPaths)) {
        const page = pages.find(({ path }) => path === `${prefix}/${winner.replace(/^\/+|\/+$/g, "")}/index.html`);
        assert.ok(page?.html.includes(`Keeps ${collection} ${index}`), `${collection} ${winner} went to the wrong record`);
        for (const { path, html } of pages) assert.ok(!html.includes(`>Loses ${collection} ${index}<`), `${path} lists a skipped record`);
        assert.ok(log.includes(`“Loses ${collection} ${index}”`) && log.includes(`“Keeps ${collection} ${index}”`), log);
      }
      assert.ok(!built.has(`blog/old-loser-${index}/index.html`));
    }
    assert.ok(pages.find(({ path }) => path === "blog/covered/index.html")!.html.includes("Covered page"));
    assert.ok(!pages.find(({ path }) => path === "blog/covered/index.html")!.html.includes('http-equiv="refresh"'));
  });

  await context.test("the footer signup loads only once it is scrolled to", () => {
    const { html } = pages.find(({ path }) => path === "about/index.html")!;
    const island = /<astro-island\b[^>]*newsletter-form[^>]*>/.exec(html)?.[0];
    assert.match(island ?? "", /\sclient="visible"/);
  });

  await context.test("an unusable canonical URL falls back to the page's own address", () => {
    const page = pages.find(({ path }) => path === "about/index.html")!;
    assert.ok(page.html.includes(`<link rel="canonical" href="${siteUrl}/about"`));
    assert.ok(sitemap.includes(`<loc>${siteUrl}/about</loc>`));
    assert.equal(log.split("has an unusable canonical URL").length - 1, 1, log);
    const trimmed = pages.find(({ path }) => path === "contact/index.html")!;
    assert.ok(trimmed.html.includes('<link rel="canonical" href="https://other.example/contact"'));
  });

  await context.test("both menus mark the page you are on, or the one it belongs to", () => {
    const marked = (path: string) => {
      const { html } = pages.find((page) => page.path === `${path}index.html`)!;
      const links = [...html.matchAll(/<a [^>]*>/g)].map(([link]) => link).filter((link) => / aria-current="/.test(link) && /link-mark|\bfills\b/.test(link));
      return links.map((link) => `${/ href="([^"]*)"/.exec(link)![1]} ${/ aria-current="(\w+)"/.exec(link)![1]}`);
    };
    assert.deepEqual(marked(""), []);
    assert.deepEqual(marked("about/"), ["/about page", "/about page"]);
    assert.deepEqual(marked("blog/category/how-to/"), ["/blog true", "/blog true"]);
    for (const path of ["shop", "cart", "sign-in"]) assert.deepEqual(marked(`${path}/`), [`/${path} page`, `/${path} page`]);
  });

  // Old article addresses are bare redirect documents, not pages.
  const documents = pages.filter(({ html }) => !/<meta http-equiv="refresh"/i.test(html));

  await context.test("every page has exactly one h1 and no skipped heading level", () => {
    const problems = documents.flatMap(({ path, html }) => {
      const levels = [...html.replace(/<script\b[\s\S]*?<\/script>/g, "").matchAll(/<h([1-6])[\s>]/g)].map((match) => Number(match[1]));
      const count = levels.filter((level) => level === 1).length;
      const skipped = levels.some((level, index) => level > (levels[index - 1] ?? 0) + 1);
      return count === 1 && !skipped ? [] : [`${path}: ${levels.join(",") || "none"}`];
    });
    assert.deepEqual(problems, []);
  });

  await context.test("no server-rendered form can be submitted natively before its script is ready", () => {
    let forms = 0;
    for (const { path, html } of documents) {
      for (const [form] of html.matchAll(/<form\b[\s\S]*?<\/form>/g)) {
        forms += 1;
        assert.match(form, /^<form[^>]*\smethod="post"/, `${path} would send fields in the URL`);
        const buttons = [...form.matchAll(/<button\b[^>]*type="submit"[^>]*>/g)];
        assert.ok(buttons.length, `${path} has no submit button`);
        for (const [button] of buttons) assert.match(button, /\sdisabled(?:=""|[\s>])/, `${path} can submit early`);
        assert.match(html, /<noscript>[^<]*JavaScript/, `${path} gives no help without JavaScript`);
      }
    }
    assert.ok(forms, "Expected server-rendered forms.");
  });

  // CI must run these. A machine without a browser skips them and says why.
  let skip: string | false = false;
  const browser = await launchChromium().catch((error: Error) => {
    if (process.env.CI) throw error;
    skip = `No browser to run with. Install Chrome or set CHROME_PATH. ${error.message.split("\n")[0]}`;
    return null;
  });
  context.after(() => browser?.close());
  const shopper = { id: "shopper", email: "shopper@example.com", name: "Sam Shopper", scope: "shop", workspace: "test", site: "main" };
  const products = demo.collections.products.flatMap((record) => toProduct(record as unknown as CmsRecord) ?? []);
  const [first, second] = products.filter((product) => product.availability === "in_stock" && product.inventory >= 8);
  assert.ok(first && second, "The demo catalogue has no two well-stocked products.");
  const replies: Record<string, unknown> = {
    "/api/auth/sign-in": { token: "token", user: shopper, expiresAt: "2999-01-01T00:00:00.000Z" },
    "/api/auth/session": { user: shopper },
    "/api/auth/account": { customer: { id: "customer", name: shopper.name, email: shopper.email } },
    "/api/shop/products": { products },
    "/api/shop/orders": { orders: [] },
    "/api/shop/discounts/validate": { valid: true, discount: { code: "SAVE10" } }
  };
  /** Price a cart as the API would. */
  function quote(body: { lines: { slug: string; quantity: number }[] }) {
    const pricedLines = body.lines.map((line) => {
      const product = products.find(({ slug }) => slug === line.slug)!;
      return { slug: line.slug, sku: product.sku, title: product.title, quantity: line.quantity, unitPrice: product.price };
    });
    const total = pricedLines.reduce((sum, line) => sum + Math.round(line.unitPrice * 100) * line.quantity, 0) / 100;
    const breakdown = {
      currency: products[0]!.currency, itemCount: body.lines.reduce((sum, line) => sum + line.quantity, 0),
      merchandiseInclVat: total, subtotal: total, discountTotal: 0, taxTotal: 0, shippingTotal: 0, total, freeShipping: true
    };
    return { revision: "a".repeat(64), currency: breakdown.currency, pricedLines, breakdown };
  }
  const cartKey = "three-acts:cart:v1:test/main";
  /** Start a browser with these products already in its cart. */
  async function fillCart(page: Page, lines: { product: typeof first; quantity: number }[], discountCode?: string) {
    await page.addInitScript(({ key, cart }) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(cart));
    }, {
      key: cartKey, cart: {
        version: 1, updatedAt: "2026-01-01T00:00:00.000Z", discountCode,
        lines: lines.map(({ product, quantity }) => ({ slug: product!.slug, sku: product!.sku, productId: product!.id, quantity }))
      }
    });
  }

  /** Serve the built site to one page. Its scripts wait, fail or run; sign-out never answers. */
  async function visit(t: TestContext, { scripts = Promise.resolve(true), javaScriptEnabled = true, viewport = { width: 1280, height: 720 }, latency = 0, dir = outDir } = {}) {
    const page = await browser!.newPage({ javaScriptEnabled, viewport, serviceWorkers: "block" });
    t.after(() => page.close());
    page.setDefaultTimeout(15_000);
    await page.route("**/*", async (route) => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== siteUrl || pathname === "/api/auth/sign-out") {
        return origin === siteUrl ? undefined : route.abort();
      }
      if (pathname.startsWith("/api/")) {
        // Each answer takes its turn, so the page is drawn between them.
        if (latency) await new Promise((done) => setTimeout(done, pathname === "/api/shop/quote" ? latency * 2 : latency));
        const data = pathname !== "/api/shop/quote" ? replies[pathname]
          : route.request().method() === "POST" ? quote(route.request().postDataJSON()) : { defaultCountry: "ZA", delivery: false };
        return data ? route.fulfill({ json: { ok: true, data } }) : route.abort();
      }
      if (pathname.endsWith(".js") && !await scripts) return route.abort();
      const file = join(dir, decodeURIComponent(pathname), extname(pathname) ? "" : "index.html");
      return route.fulfill({ path: file }).catch(() => route.abort());
    });
    return page;
  }

  await context.test("what was typed or chosen before a form was ready is kept", { skip }, async (t) => {
    let release!: (value: boolean) => void;
    const page = await visit(t, { scripts: new Promise<boolean>((resolve) => { release = resolve; }) });
    await page.goto(`${siteUrl}/agencies`, { waitUntil: "commit" });
    const form = page.locator("main form");
    await form.locator("input[name=name]").fill("Early Bird");
    await form.locator("input[name=consent]").check();
    await form.locator("input[name=brief]").setInputFiles({ name: "brief.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n%%EOF\n") });
    release(true);
    await form.locator("button[type=submit]:not([disabled])").waitFor();
    await form.getByRole("button", { name: "Remove file" }).waitFor();
    assert.equal(await form.locator("input[name=name]").inputValue(), "Early Bird");
    assert.equal(await form.locator("input[name=consent]").isChecked(), true);
    assert.equal(await form.locator(".stalled-help").count(), 0);
  });

  await context.test("a form whose script never loads says what to do after a moment", { skip }, async (t) => {
    const page = await visit(t, { scripts: Promise.resolve(false) });
    await page.goto(`${siteUrl}/contact`);
    const help = page.locator("main form .stalled-help");
    const submit = page.locator("main form button[type=submit]");
    const before = await submit.boundingBox();
    assert.equal(await help.isVisible(), false);
    // Skip the delay rather than wait for it.
    await page.evaluate("document.getAnimations().forEach((animation) => animation.finish())");
    assert.equal(await help.isVisible(), true);
    assert.match(await help.innerText(), /Reload the page, or email \S+@\S+ instead/);
    assert.deepEqual(await submit.boundingBox(), before);
    // The region exists before the message does, so its appearance is announced.
    assert.match(await page.locator("main form [role=status]").innerText(), /This form hasn’t loaded/);
    assert.ok(await submit.isDisabled());

    const off = await visit(t, { javaScriptEnabled: false });
    await off.goto(`${siteUrl}/contact`);
    assert.equal(await off.locator("main form .stalled-help").evaluate((element) => element.checkVisibility()), false);
  });

  await context.test("the playbook records what visitors do, after they agree and without what they type", { skip }, async (t) => {
    const page = await visit(t);
    await page.route("https://www.googletagmanager.com/**", (route) => route.fulfill({ contentType: "text/javascript", body: "" }));
    type Recorded = [string, Record<string, unknown>];
    const recorded = () => page.evaluate(() => ((window as { threeActsGtagLayer?: ArrayLike<unknown>[] }).threeActsGtagLayer ?? [])
      .map((entry) => [...Array.from(entry)]).filter(([kind]) => kind === "event").map(([, name, params]) => [name, params])) as Promise<Recorded[]>;
    const named = async (name: string) => (await recorded()).filter(([event]) => event === name).map(([, params]) => params);

    await page.goto(`${siteUrl}/contact`);
    const prompt = page.getByRole("group", { name: "Analytics preferences" });
    // Both answers are on screen at once, and neither stands out.
    const [refuse, allow] = [prompt.getByRole("button", { name: "Don’t allow" }), prompt.getByRole("button", { name: "Allow", exact: true })];
    assert.ok(await refuse.isVisible() && await allow.isVisible());
    assert.equal(await refuse.getAttribute("class"), await allow.getAttribute("class"));
    assert.deepEqual(await recorded(), []);
    await allow.click();
    await prompt.waitFor({ state: "hidden" });

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    // Filling a field scrolls back up, which can come before the page has noticed the bottom.
    await page.waitForFunction(() => ((window as { threeActsGtagLayer?: ArrayLike<{ percent_scrolled?: number }>[] }).threeActsGtagLayer ?? []).some((entry) => entry[2]?.percent_scrolled === 90));
    const form = page.locator("main form");
    await form.locator("input[name=name]:not([disabled])").fill("Ada Private");
    await form.locator("input[name=email]").fill("ada@example.com");
    await page.waitForFunction(() => ((window as { threeActsGtagLayer?: ArrayLike<unknown>[] }).threeActsGtagLayer ?? []).some((entry) => entry[1] === "form_start"));
    assert.equal((await named("page_view")).length, 1);
    assert.deepEqual((await named("scroll")).map(({ percent_scrolled: depth }) => depth), [25, 50, 75, 90]);
    assert.deepEqual((await named("form_start")).map(({ content_id: id }) => id), ["contact"]);

    await page.evaluate(() => document.addEventListener("click", (event) => event.preventDefault()));
    await page.locator("footer a[href='/faq']").click();
    await page.locator("footer a[href^='mailto:']").click();
    await page.locator("header a[href='/cart'], header a[href='/sign-in']").first().click();
    assert.deepEqual((await named("click")).map(({ link_url: url, outbound }) => [url, outbound]), [
      [`${siteUrl}/faq`, "false"], [await page.locator("footer a[href^='mailto:']").getAttribute("href"), "false"]
    ]);
    assert.doesNotMatch(JSON.stringify(await recorded()), /Ada|ada@/);
  });

  await context.test("a form says which ad brought the visitor, also when they agree on a later page", { skip }, async (t) => {
    // The provider's script is blocked here, as by an ad blocker.
    const page = await visit(t);
    const sent: { source?: string; body: string }[] = [];
    await page.route("**/api/forms/submit*", (route) => {
      sent.push({ source: route.request().headers()["x-visit-source"], body: route.request().postData()! });
      return route.fulfill({ json: { ok: true, data: { id: "form" } } });
    });
    const send = async () => {
      const form = page.locator("main form");
      await form.locator("button[type=submit]:not([disabled])").waitFor();
      for (const [name, value] of [["name", "Ana"], ["email", "ana@example.com"], ["message", "Hello"]]) await form.locator(`[name=${name}]`).fill(value!);
      await form.locator("button[type=submit]").click();
      await page.locator("main [role=status]:focus").waitFor();
      return sent.at(-1)!;
    };
    const kept = () => page.evaluate(() => localStorage.getItem("three-acts:visit-source"));

    await page.goto(`${siteUrl}/?utm_source=facebook&utm_medium=paid&utm_campaign=summer-sale&fbclid=click`);
    await page.goto(`${siteUrl}/contact`);
    assert.equal(await kept(), null);
    assert.equal((await send()).source, undefined);

    await page.goto(`${siteUrl}/contact`);
    await page.getByRole("button", { name: "Allow", exact: true }).click();
    const { body, source } = await send();
    const { ads, pages } = JSON.parse(source!) as { ads: { source: string; campaign: string }[]; pages: string[] };
    assert.deepEqual(ads.map((ad) => [ad.source, ad.campaign]), [["facebook", "summer-sale"]]);
    assert.deepEqual(pages, ["/", "/contact"]);
    assert.doesNotMatch(body, /facebook|summer-sale/);

    await page.locator("footer").getByText("Analytics preferences").click();
    await page.getByRole("button", { name: "Turn off" }).click();
    assert.equal(await kept(), null);
  });

  await context.test("the keyboard goes to the field to correct, and stays put while a form is sent", { skip }, async (t) => {
    const page = await visit(t);
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    const sent: (string | null)[] = [];
    await page.route("**/api/forms/submit*", async (route) => {
      sent.push(new URL(route.request().url()).searchParams.get("analytics"));
      await answered;
      await route.fulfill({ json: { ok: true, data: { id: "form" } } });
    });
    await page.goto(`${siteUrl}/contact`);
    const form = page.locator("main form");
    const submit = form.locator("button[type=submit]");
    await form.locator("button[type=submit]:not([disabled])").waitFor();
    await submit.press("Enter");
    await form.locator("[name=name]:focus").waitFor();
    await form.locator("[name=name]").fill("Ana");
    assert.equal(await form.locator("[name=name][aria-invalid]").count(), 0, "a corrected field still shows its error");
    await form.locator("[name=email]").fill("ana@example.com");
    await form.locator("[name=message]").fill("Hello");
    await submit.press("Enter");
    await form.locator("button[aria-busy]:focus").waitFor();
    await submit.press("Enter");
    answer();
    await page.locator("main [role=status]:focus").waitFor();
    assert.deepEqual(sent, ["unanswered"], "sent once, with what analytics made of the visit");
  });

  await context.test("a new password that doesn't match says so until either one changes", { skip }, async (t) => {
    const page = await visit(t);
    await page.route("**/api/auth/password-reset", (route) => route.fulfill({ json: { ok: true, data: { reset: true } } }));
    for (const [path, repeat] of [["/sign-up", "confirm-password"], ["/account/password#token=token", "repeat"]] as const) {
      await page.goto(`${siteUrl}${path}`);
      const submit = page.locator("main form button[type=submit]:not([disabled])");
      const password = page.locator("main [name=password]");
      await submit.press("Enter");
      await page.locator("main form [aria-invalid]:focus").waitFor();
      if (path === "/sign-up") {
        await page.locator("main [name=name]").fill("Ana");
        await page.locator("main [name=email]").fill("ana@example.com");
      }
      await password.fill("correct horse");
      await page.locator(`main [name=${repeat}]`).fill("correct horse battery");
      await submit.press("Enter");
      await page.locator(`main [name=${repeat}][aria-invalid]:focus`).waitFor();
      await password.fill("correct horse battery");
      assert.equal(await page.locator("main form [aria-invalid]").count(), 0, path);
    }
    await page.locator("main form button[type=submit]").press("Enter");
    await page.locator("main [role=status]:focus", { hasText: "Your password is saved." }).waitFor();
  });

  await context.test("a review keeps the keyboard while it is sent", { skip }, async (t) => {
    const page = await visit(t);
    let answer!: () => void;
    const answered = new Promise<void>((resolve) => { answer = resolve; });
    await page.route("**/api/shop/products/*/reviews", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { ok: true, data: { reviews: [] } } });
      await answered;
      await route.fulfill({ json: { ok: true, data: { review: { id: "review" } } } });
    });
    await page.goto(`${siteUrl}/shop/${first.slug}`);
    await page.locator("#reviews").scrollIntoViewIfNeeded();
    await page.locator("#reviews astro-island:not([ssr]), astro-island:not([ssr]) #reviews").first().waitFor();
    await page.getByRole("button", { name: "Write a review" }).click();
    await page.getByLabel("Review title").fill("Great");
    await page.getByLabel("Your name").fill("Ana");
    await page.getByLabel("Rating").selectOption("5");
    await page.getByLabel("Your review").fill("Good");
    await page.getByRole("button", { name: "Submit review" }).press("Enter");
    const sending = page.locator("button[aria-busy]", { hasText: "Submit review" });
    await sending.waitFor();
    // A browser takes the focus from a disabled button only once it has drawn it.
    await page.evaluate("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))");
    assert.ok(await sending.evaluate((button) => button === document.activeElement));
    answer();
    await page.locator("[tabindex='-1']:focus", { hasText: "awaiting approval" }).waitFor();
  });

  await context.test("sign-out says it is in progress", { skip }, async (t) => {
    const page = await visit(t);
    await page.goto(`${siteUrl}/sign-in?next=/account`);
    await page.locator("main input[type=email]").fill(shopper.email);
    await page.locator("main input[type=password]").fill("correct horse battery");
    await page.locator("main form button[type=submit]:not([disabled])").click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByText("Signing out…").waitFor();
  });

  async function signIn(page: Page) {
    await page.goto(`${siteUrl}/sign-in?next=/account`);
    await page.locator("main input[type=email]").fill(shopper.email);
    await page.locator("main input[type=password]").fill("correct horse battery");
    await page.locator("main form button[type=submit]:not([disabled])").click();
    await page.getByText("Signed in as").waitFor();
  }

  const ready = "main form button[type=submit]:not([disabled])";
  const arrivals: { path: string; settled: string; cart?: boolean | "one"; signedIn?: boolean }[] = [
    { path: "/sign-up", settled: ready },
    { path: "/sign-in", settled: ready },
    { path: "/account", settled: "text=Signed in as", signedIn: true },
    { path: "/cart", settled: "text=Your cart is empty" },
    { path: "/cart", settled: "text=Proceed to checkout >> visible=true", cart: true },
    { path: "/checkout", settled: "text=Your cart is empty" },
    { path: "/checkout", settled: ready, cart: true },
    { path: "/cart", settled: "text=Proceed to checkout >> visible=true", cart: "one" }
  ];

  await context.test("pages that need a script don't jump as it arrives", { skip }, async (t) => {
    const jumps: string[] = [];
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      for (const { path, settled, cart, signedIn } of arrivals) {
        let gate = Promise.resolve(true);
        let release = () => {};
        const scripts = { then: (...args: Parameters<Promise<boolean>["then"]>) => gate.then(...args) } as Promise<boolean>;
        const page = await visit(t, { viewport, scripts, latency: 200 });
        if (cart) await fillCart(page, cart === "one" ? [{ product: first, quantity: 1 }] : [{ product: first, quantity: 1 }, { product: second, quantity: 2 }]);
        if (signedIn) await signIn(page);
        await page.addInitScript(() => {
          const state = window as unknown as { shifted: number };
          state.shifted = 0;
          new PerformanceObserver((list) => {
            for (const entry of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) {
              if (!entry.hadRecentInput) state.shifted += entry.value;
            }
          }).observe({ type: "layout-shift", buffered: true });
        });
        // A slow connection: the page paints well before its scripts arrive.
        gate = new Promise<boolean>((resolve) => { release = () => resolve(true); });
        await page.goto(`${siteUrl}${path}`, { waitUntil: "commit" });
        await page.locator("footer").waitFor({ state: "attached" });
        await painted(page);
        release();
        await page.locator(settled).first().waitFor();
        await painted(page);
        const shifted = await page.evaluate(() => (window as unknown as { shifted: number }).shifted);
        if (shifted >= 0.1) jumps.push(`${path}${cart ? " with items" : ""} at ${viewport.width}px: ${shifted.toFixed(3)}`);
        await page.close();
      }
    }
    assert.deepEqual(jumps, []);
  });

  /** Blank height between the last thing on the page and its footer. */
  const gap = (page: Page) => page.evaluate(() => {
    const bottoms = [...document.querySelectorAll("main *:not(:has(*))")]
      .filter((element) => element.checkVisibility({ visibilityProperty: true }) && element.getBoundingClientRect().height > 1)
      .map((element) => element.getBoundingClientRect().bottom);
    return Math.round(document.querySelector("footer")!.getBoundingClientRect().top - Math.max(...bottoms));
  });

  await context.test("the cart and checkout leave no blank screen above the footer", { skip }, async (t) => {
    const gaps: string[] = [];
    for (const viewport of [{ width: 390, height: 844 }, { width: 1440, height: 900 }]) {
      for (const [path, settled, filled] of [
        ["/cart", "text=Your cart is empty", false], ["/checkout", "text=Your cart is empty", false],
        ["/cart", "text=Proceed to checkout >> visible=true", true]
      ] as const) {
        const page = await visit(t, { viewport });
        if (filled) await fillCart(page, [{ product: first, quantity: 1 }]);
        await page.goto(`${siteUrl}${path}`);
        await page.locator(settled).first().waitFor();
        await page.locator("footer").waitFor();
        await painted(page);
        const blank = await gap(page);
        // The space claude/platform-hardening leaves, measured from the last line of text or button.
        if (blank > 170) gaps.push(`${path}${filled ? " with an item" : ""} at ${viewport.width}px: ${blank}px`);
        await page.close();
      }
    }
    assert.deepEqual(gaps, []);
  });

  await context.test("an empty cart says so before its script arrives, and a full one never does", { skip }, async (t) => {
    for (const path of ["/cart", "/checkout"]) {
      const empty = await visit(t, { scripts: Promise.resolve(false) });
      await empty.goto(`${siteUrl}${path}`);
      assert.match(await empty.locator("main").innerText(), /Your cart is empty/);
      assert.doesNotMatch(await empty.locator("main").innerText(), /Loading/);
      assert.ok(await empty.locator("footer").isVisible());
      await empty.close();

      const full = await visit(t, { scripts: Promise.resolve(false) });
      await fillCart(full, [{ product: first, quantity: 1 }]);
      await full.goto(`${siteUrl}${path}`);
      assert.match(await full.locator("main").innerText(), /Loading/);
      assert.doesNotMatch(await full.locator("main").innerText(), /cart is empty/);
      // The footer waits out of sight, but not forever.
      assert.equal(await full.locator("footer").isVisible(), false);
      await full.evaluate("document.getAnimations().forEach((animation) => animation.finish())");
      assert.ok(await full.locator("footer").isVisible());
      await full.close();
    }
  });

  await context.test("the shop's headings don't touch the cards above them on a phone", { skip }, async (t) => {
    const page = await visit(t, { viewport: { width: 390, height: 844 } });
    await page.goto(`${siteUrl}/shop`);
    const space = await page.evaluate(() => {
      const heading = [...document.querySelectorAll("main h2")].find((element) => element.textContent === "All pieces")!;
      const before = heading.closest("section")!.previousElementSibling!;
      const bottom = Math.max(...[...before.querySelectorAll("a")].map((card) => card.getBoundingClientRect().bottom));
      return heading.getBoundingClientRect().top - bottom;
    });
    assert.ok(space >= 32, `${space}px`);
  });

  await context.test("without JavaScript, client-only pages say so and leave no gap", { skip }, async (t) => {
    const page = await visit(t, { javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    for (const path of ["/sign-in", "/sign-up", "/account", "/cart", "/checkout"]) {
      await page.goto(`${siteUrl}${path}`);
      const main = page.locator("main");
      assert.match(await main.innerText(), /needs? JavaScript\. Turn it on/, path);
      assert.doesNotMatch(await main.innerText(), /cart is empty|Loading/, path);
      assert.ok((await main.boundingBox())!.height < 700, `${path} leaves a blank gap`);
    }
  });

  const focused = (page: Page) => page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName);
  const stored = (page: Page) => page.evaluate((key) => (JSON.parse(localStorage.getItem(key)!) as { lines: { slug: string; quantity: number }[] }).lines, cartKey);
  /** Keep cart writes waiting, as a slow save would, until the returned call. */
  async function holdCart(page: Page) {
    await page.evaluate((key) => new Promise<void>((held) => {
      void navigator.locks.request(key, () => {
        held();
        return new Promise<void>((release) => { (window as unknown as { releaseCart: () => void }).releaseCart = release; });
      });
    }), cartKey);
    return () => page.evaluate(() => (window as unknown as { releaseCart: () => void }).releaseCart());
  }

  await context.test("a keyboard cart change keeps focus and is announced, however quick", { skip }, async (t) => {
    const page = await visit(t);
    await fillCart(page, [{ product: first, quantity: 1 }]);
    await page.goto(`${siteUrl}/cart`);
    const increase = `Increase Quantity for ${first.title}`;
    const amount = page.getByRole("textbox", { name: `Quantity for ${first.title}` });
    const news = page.getByTestId("cart-news");
    await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
    assert.equal(await news.innerText(), "", "Nothing has changed yet.");

    await page.getByRole("button", { name: increase }).focus();
    let release = await holdCart(page);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    assert.equal(await focused(page), increase);
    assert.equal(await amount.inputValue(), "3");
    await release();
    await news.getByText(/quantity 3\. Total \S+/).waitFor();
    assert.equal(await focused(page), increase);
    assert.equal((await stored(page))[0]!.quantity, 3);

    // Another tab gets there first.
    release = await holdCart(page);
    await page.keyboard.press("Enter");
    await page.evaluate((key) => {
      const cart = JSON.parse(localStorage.getItem(key)!);
      cart.lines[0].quantity = 7;
      cart.lineRevisions[cart.lines[0].slug] = "elsewhere";
      cart.history.push("elsewhere");
      localStorage.setItem(key, JSON.stringify(cart));
    }, cartKey);
    await release();
    await news.getByText(`We couldn’t change the quantity of ${first.title}. It’s 7.`).waitFor();
    assert.equal(await amount.inputValue(), "7");
    assert.equal(await focused(page), increase);

    // Past the stock there is nothing to add, but nowhere to lose focus either.
    await page.reload();
    await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
    const limit = Math.min(99, first.inventory);
    await amount.fill(String(limit + 5));
    await amount.press("Enter");
    await news.getByText(`${first.title}: ${fullCartMessage(first)}`).waitFor();
    await page.getByRole("button", { name: increase }).focus();
    await page.keyboard.press("Enter");
    assert.equal(await focused(page), increase);
    assert.equal((await stored(page))[0]!.quantity, limit);
  });

  await context.test("while a change saves, no old price or total stands beside the new quantity", { skip }, async (t) => {
    const page = await visit(t);
    await fillCart(page, [{ product: first, quantity: 1 }, { product: second, quantity: 1 }]);
    await page.goto(`${siteUrl}/cart`);
    const summary = page.getByRole("region", { name: "Order summary" });
    const line = page.locator("main li").filter({ hasText: first.title });
    const news = page.getByTestId("cart-news");
    const checkout = page.getByRole("link", { name: "Proceed to checkout" });
    await checkout.waitFor();
    const price = (quantity: number) => formatMoney(first.price * quantity, first.currency);

    const release = await holdCart(page);
    const increase = page.getByRole("button", { name: `Increase Quantity for ${first.title}` });
    await increase.click();
    await increase.click();
    await line.locator(".animate-pulse").waitFor();
    // Neither seen nor read out: only "each" names an amount.
    assert.ok(!(await line.innerText()).replace(/\S+ each/, "").includes("$"), await line.innerText());
    assert.doesNotMatch(await line.ariaSnapshot(), new RegExp(`\\${price(1)}(?! each)`));
    // The rows stay, with no figure to mistake for the new one.
    assert.match(await summary.innerText(), /Subtotal[\s\S]*Total/);
    assert.doesNotMatch(await summary.innerText(), /\$|\d items/);
    assert.equal(await checkout.count(), 0);
    assert.ok(await summary.getByRole("button", { name: "Proceed to checkout" }).isDisabled());
    assert.equal(await news.innerText(), "");
    assert.equal(await page.locator("main [role=status]").getByText(/Updating/).count(), 0, "Each press would be read out.");
    assert.equal(await summary.locator(".animate-pulse").first().evaluate((element) => getComputedStyle(element).animationName), "pulse");
    await page.emulateMedia({ reducedMotion: "reduce" });
    assert.equal(await summary.locator(".animate-pulse").first().evaluate((element) => getComputedStyle(element).animationName), "none");
    await release();
    await news.getByText(/quantity 3\. Total \S+/).waitFor();
    await checkout.waitFor();
    assert.equal(await line.locator(".animate-pulse").count(), 0);
    assert.ok((await line.innerText()).includes(price(3)));

    // A change elsewhere turns this one down, and the change waiting behind it isn't sent.
    const held = await holdCart(page);
    await increase.click();
    await page.getByRole("button", { name: `Increase Quantity for ${second.title}` }).click();
    await page.evaluate((key) => {
      const cart = JSON.parse(localStorage.getItem(key)!);
      cart.lines[0].quantity = 7;
      cart.lineRevisions[cart.lines[0].slug] = "elsewhere";
      cart.history.push("elsewhere");
      localStorage.setItem(key, JSON.stringify(cart));
    }, cartKey);
    await held();
    await news.getByText(`It’s 7. Your other changes weren’t saved either.`).waitFor();
  });

  await context.test("nothing moves while a change saves and its total is worked out", { skip }, async (t) => {
    const moved: string[] = [];
    const listed = first.price;
    t.after(() => { first.price = listed; });
    for (const width of [320, 390, 768, 1024, 1440]) {
      // The last price is wide enough to outgrow the space an everyday one takes.
      for (const [code, unit] of [[undefined, listed], ["SAVE10", listed], [undefined, 45_000]] as const) {
        first.price = unit;
        const page = await visit(t, { viewport: { width, height: 900 }, latency: 300 });
        await fillCart(page, [{ product: first, quantity: 1 }, { product: second, quantity: 1 }], code);
        await page.goto(`${siteUrl}/cart`);
        const news = page.getByTestId("cart-news");
        await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
        await painted(page);
        const places = () => page.evaluate(() => Object.fromEntries(
          [...document.querySelectorAll("main li button, main li input, main li [data-testid=line-price], main section button, main section a, footer")].map((element, index) => {
            const box = element.getBoundingClientRect();
            const { y, height } = box;
            // A price may grow within its own place; only its right edge and line are fixed.
            const price = element.getAttribute("data-testid") === "line-price";
            // On a phone it floats between the controls; at the end of a row, its end stays put.
            const spread = price && getComputedStyle(element.parentElement!).justifyContent === "space-between";
            const x = !price ? box.x : spread ? 0 : box.right;
            const width = price ? 0 : box.width;
            const name = element.getAttribute("aria-label") ?? (element.tagName === "FOOTER" ? "footer" : price ? "price" : element.textContent);
            return [`${index} ${name}`, [x, y + scrollY, width, height].map(Math.round).join()];
          })));
        // At rest the price stands between the stepper and Remove, on their line.
        // On phones a very wide price wraps the line, as it always has.
        if (width >= 768 || (width === 390 && unit === listed)) {
          const row = page.locator("main li").first();
          const boxes = await Promise.all([row.getByRole("button", { name: /^Increase/ }), row.getByTestId("line-price"), row.getByRole("button", { name: /^Remove/ })]
            .map(async (part) => (await part.boundingBox())!));
          // Around 1024 the column is narrow and Remove takes the next line.
          if (width === 1024) boxes.pop();
          const [stepper, price, remove] = boxes as [typeof boxes[0], typeof boxes[0], typeof boxes[0] | undefined];
          assert.ok(stepper.x + stepper.width <= price.x && (!remove || price.x + price.width <= remove.x), `${width}px: ${JSON.stringify(boxes)}`);
          assert.equal(new Set(boxes.map((box) => Math.round((box.y + box.height / 2) / 4))).size, 1, `${width}px: ${JSON.stringify(boxes)}`);
        }
        const before = await places();
        // There it may wrap as the total grows, depending on the font: only the stepper being pressed must stay put.
        const mayWrap = width < 768 && unit !== listed;
        const near = (a: string, b: string) => a.split(",").every((value, index) => Math.abs(Number(value) - Number(b.split(",")[index])) <= 4);
        const compare = async (when: string) => {
          const now = await places();
          for (const key of Object.keys(before)) {
            if (mayWrap && (!/Quantity for/.test(key) || !key.includes(first.title) || near(before[key]!, now[key]!))) continue;
            if (before[key] !== now[key]) moved.push(`${width}px ${unit} ${code ?? "no code"}, ${when}: ${key} ${before[key]} -> ${now[key]}`);
          }
        };
        const release = await holdCart(page);
        // Three times the first price is a digit longer.
        const increase = page.getByRole("button", { name: `Increase Quantity for ${first.title}` });
        await increase.click();
        await increase.click();
        await painted(page);
        await compare("saving");
        await release();
        await page.locator("main li .animate-pulse").waitFor({ state: "detached" });
        await painted(page);
        await compare("pricing");
        await news.getByText(/quantity 3\. Total \S+/).waitFor();
        await painted(page);
        await compare("after");
        await page.close();
      }
    }
    assert.deepEqual(moved, []);
  });

  /** Words drawn across two lines, among the elements given. */
  const broken = (page: Page, selector: string) => page.evaluate((selector) => [...document.querySelectorAll(selector)].flatMap((element) => {
    const text = [...element.childNodes].find((node) => node.nodeType === 3)!;
    const range = document.createRange();
    return [...(text?.textContent ?? "").matchAll(/\S{1,20}(?=\s|$)/g)].filter((word) => {
      if (word.index && !/\s/.test(text.textContent![word.index - 1]!)) return false;
      range.setStart(text, word.index);
      range.setEnd(text, word.index + word[0].length);
      return new Set([...range.getClientRects()].map((box) => Math.round(box.top))).size > 1;
    }).map((word) => word[0]);
  }), selector);
  const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

  await context.test("cart names keep their words whole, and a very long one never scrolls the page sideways", { skip }, async (t) => {
    const listed = { title: first.title, price: first.price };
    t.after(() => { Object.assign(first, listed); });
    const problems: string[] = [];
    for (const product of [listed, { title: "Neon Postgres Integration", price: 450_000 }, { title: `Kit ${"unbroken".repeat(9)}`, price: 450_000 }]) {
      Object.assign(first, product);
      const page = await visit(t, { viewport: { width: 1024, height: 900 } });
      await fillCart(page, [{ product: first, quantity: 1 }, { product: second, quantity: 1 }]);
      await page.goto(`${siteUrl}/cart`);
      await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
      for (const width of [320, 375, 768, 1024, 1080, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await painted(page);
        const words = await broken(page, "main li a, main li a ~ span");
        if (words.length) problems.push(`${width}px ${product.title}: split ${words.join(", ")}`);
        const extra = await sideways(page);
        if (extra > 0) problems.push(`${width}px ${product.title}: ${extra}px sideways`);
      }
      await page.close();
    }
    assert.deepEqual(problems, []);
  });

  await context.test("one very long footer label doesn't break the other columns' words", { skip }, async (t) => {
    const page = await visit(t, { viewport: { width: 1440, height: 900 } });
    await page.goto(`${siteUrl}/about`);
    await page.locator("footer nav ul a").first().evaluate((link) => { link.textContent = "unbroken".repeat(9); });
    assert.deepEqual(await broken(page, "footer nav > p, footer nav ul li:not(:first-child) a"), []);
    assert.equal(await sideways(page), 0);
  });

  /** The same site with carts saved to accounts. */
  const memberDir = join(sandbox, "saved-cart");
  if (!skip) await build(memberDir, { PUBLIC_SAVED_CART: "true" });

  await context.test("a signed-in shopper, or unreadable storage, is never told the cart is empty before the script knows", { skip }, async (t) => {
    for (const [who, prepare] of [
      ["signed in", (page: Page) => page.addInitScript(() => localStorage.setItem("three-acts:session:v1:any", "{}"))],
      ["storage blocked", (page: Page) => page.addInitScript(() => { Storage.prototype.getItem = () => { throw new Error("blocked"); }; })]
    ] as const) {
      const page = await visit(t, { scripts: Promise.resolve(false), dir: memberDir });
      await prepare(page);
      await page.goto(`${siteUrl}/cart`);
      assert.match(await page.locator("main").innerText(), /Loading/, who);
      assert.doesNotMatch(await page.locator("main").innerText(), /cart is empty/, who);
      // A script that never comes is owned up to.
      await page.evaluate("document.getAnimations().forEach((animation) => animation.finish())");
      assert.match(await page.locator("main").innerText(), /This page hasn’t loaded\. Reload it/, who);
      await page.close();
    }
  });

  await context.test("the footer returns as soon as the cart or checkout has settled", { skip }, async (t) => {
    for (const [path, settled, dir] of [
      ["/cart", "text=Proceed to checkout >> visible=true", outDir],
      ["/checkout", ready, outDir],
      // The saved cart can't be read, so the page asks and has nothing more to add.
      ["/cart", "text=Check your saved cart >> visible=true", memberDir]
    ] as const) {
      const page = await visit(t, { dir });
      await fillCart(page, [{ product: first, quantity: 1 }]);
      if (dir === memberDir) await signIn(page);
      await page.goto(`${siteUrl}${path}`);
      await page.locator(settled).first().waitFor();
      // Well before the fallback that would show it anyway.
      await page.locator("html:not([data-cart-pending])").waitFor({ timeout: 2000 });
      assert.ok(await page.locator("footer").isVisible(), path);
      await page.close();
    }
  });

  await context.test("a quantity is announced only with the total that goes with it", { skip }, async (t) => {
    const page = await visit(t);
    let release!: () => void;
    let gate = Promise.resolve();
    await page.route(`${siteUrl}/api/shop/quote`, async (route) => {
      if (route.request().method() === "POST") await gate;
      await route.fallback();
    });
    await fillCart(page, [{ product: first, quantity: 1 }]);
    await page.goto(`${siteUrl}/cart`);
    await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
    gate = new Promise((resolve) => { release = resolve; });
    await page.getByRole("button", { name: `Increase Quantity for ${first.title}` }).click();
    // The line is saved; its total is still on the way.
    await page.locator("main li .animate-pulse").waitFor({ state: "detached" });
    await painted(page);
    assert.equal(await page.getByTestId("cart-news").innerText(), "");
    release();
    await page.getByTestId("cart-news").getByText(/quantity 2\. Total \S+/).waitFor();
  });

  await context.test("removing a line moves focus to what is left", { skip }, async (t) => {
    const page = await visit(t);
    await fillCart(page, [{ product: first, quantity: 1 }, { product: second, quantity: 1 }]);
    await page.goto(`${siteUrl}/cart`);
    const news = page.getByTestId("cart-news");
    await page.getByRole("link", { name: "Proceed to checkout" }).waitFor();
    await page.getByRole("button", { name: `Remove ${first.title}` }).focus();
    await page.keyboard.press("Enter");
    await news.getByText(new RegExp(`removed\\. Total \\S+`)).waitFor();
    assert.equal(await focused(page), `Remove ${second.title}`);
    await page.keyboard.press("Enter");
    await news.getByText(`${second.title} removed. Your cart is empty.`).waitFor();
    assert.equal(await page.evaluate(() => document.activeElement?.textContent?.includes("Your cart is empty")), true);
  });

  await context.test("a footer signup whose script fails says so once it has been seen", { skip }, async (t) => {
    const page = await visit(t, { scripts: Promise.resolve(false) });
    await page.goto(`${siteUrl}/about`);
    const help = page.locator("footer .stalled-help");
    const finish = () => page.evaluate("document.getAnimations().forEach((animation) => animation.finish())");
    await finish();
    assert.equal(await help.isVisible(), false, "Nobody has scrolled to it yet.");
    await page.locator("footer form").scrollIntoViewIfNeeded();
    await page.locator("[data-seen]").waitFor({ state: "attached" });
    assert.equal(await help.isVisible(), false);
    await finish();
    assert.equal(await help.isVisible(), true);
    assert.match(await help.innerText(), /This signup hasn’t loaded\. Reload the page/);

    const working = await visit(t);
    await working.goto(`${siteUrl}/about`);
    await working.locator("footer form").scrollIntoViewIfNeeded();
    await working.locator(`footer ${ready.slice("main ".length)}`).waitFor();
    assert.equal(await working.locator("footer .stalled-help").count(), 0);
  });

  await context.test("axe finds no violations on one page of each kind", { skip }, async (t) => {
    const axe = await readFile(join(project, "node_modules/axe-core/axe.min.js"), "utf8");
    const article = demo.collections.articles[0]!.values.slug;
    const paths = [
      "/", "/about", "/blog", `/blog/${article}`, "/blog/category/how-to", `/authors/${demo.collections.authors[0]!.values.slug}`,
      "/shop", `/shop/${first.slug}`, "/shop/category/apps", "/faq", "/contact", "/agencies", "/docs", "/changelog", "/careers",
      "/licenses", "/terms", "/404.html", "/sign-in", "/sign-up", "/cart", "/checkout", "/account"
    ];
    const found: string[] = [];
    const page = await visit(t);
    await fillCart(page, [{ product: first, quantity: 1 }]);
    await signIn(page);
    for (const path of paths) {
      // Signed out for the two pages that would otherwise send the shopper away.
      const signedOut = path === "/sign-in" || path === "/sign-up" ? await visit(t) : undefined;
      const target = signedOut ?? page;
      await target.goto(`${siteUrl}${path}`, { waitUntil: "load" });
      await target.waitForFunction(() => !document.querySelector("astro-island[ssr][client=load]"));
      if (path === "/account") await target.getByText("Signed in as").waitFor();
      if (path === "/cart") await target.getByRole("link", { name: "Proceed to checkout" }).waitFor();
      if (path === "/checkout") await target.locator(ready).waitFor();
      await target.addScriptTag({ content: axe });
      const violations = await target.evaluate(async () => {
        const { axe } = window as unknown as { axe: { run(): Promise<{ violations: { id: string; nodes: { target: string[] }[] }[] }> } };
        return (await axe.run()).violations.map(({ id, nodes }) => `${id} ${nodes[0]!.target.join(" ")}`);
      });
      found.push(...violations.map((violation) => `${path}: ${violation}`));
      await signedOut?.close();
    }
    assert.deepEqual(found, []);
  });
});
