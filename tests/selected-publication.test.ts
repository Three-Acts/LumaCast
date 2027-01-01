import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execute = promisify(execFile);
const project = fileURLToPath(new URL("..", import.meta.url));
const site = "test/journal";
const canonicalOrigin = "https://journal.example";
const secret = "staging-test-only".repeat(2);
const featureDigest = createHash("sha256").update("[]").digest("hex");
const timestamp = "2026-12-12T08:00:00.000Z";
const revisionTime = "2026-12-17T11:00:00.000Z";

function published(id: string, values: Record<string, string | boolean>) {
  return { id, publishStatus: "published", createdAt: timestamp, modifiedAt: timestamp, values };
}

const original = { title: "Summer newsletter", slug: "summer-newsletter" };
const edited = { title: "Winter dispatch", slug: "winter-dispatch" };
const related = { title: "Live related story", slug: "related" };

// The API owns version selection. The website sees only the resulting snapshots.
function snapshot(article: typeof original) {
  const byline = { author: "alex", category: "release-notes" };
  const collections: Record<string, ReturnType<typeof published>[]> = {
    "site-settings": [published("site", { siteName: "Journal", allowIndexing: true })],
    authors: [published("author", { name: "Alex", slug: "alex" })],
    "article-categories": [published("category", { name: "Release notes", slug: "release-notes" })],
    articles: [
      { ...published("selected", { ...byline, ...article, featured: true }), modifiedAt: article === edited ? revisionTime : timestamp },
      published("unselected", { ...byline, ...related })
    ]
  };
  return { site, revision: randomUUID(), collections, redirects: [] };
}

test("one article edit updates every static reference while another article retains its live version", { timeout: 120_000 }, async (t) => {
  let live = snapshot(original);
  const staged = snapshot(edited);
  const server = createServer((request, response) => {
    const { pathname } = new URL(request.url!, "http://localhost");
    const collection = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(pathname)?.[1];
    const records = collection && (live.collections[collection] ?? []);
    const scoped = request.headers["x-workspace"] === "test" && request.headers["x-site"] === "journal";
    const data = pathname === "/api/site/features" ? { features: [] }
      : pathname === "/api/site/staging" && request.headers["x-staging-secret"] === secret ? staged
      : pathname === "/api/site/revision" ? { site, revision: live.revision, featureDigest, canonicalOrigin }
      : pathname === "/api/content/redirects" ? { redirects: [] }
      : records ? { records, total: records.length } : undefined;
    if (!scoped || !data) return response.writeHead(403).end();
    response.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true, data }));
  });
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");

  // Use one disposable checkout across builds to catch obsolete paths or stale caches.
  const cwd = await mkdtemp(join(tmpdir(), "selected-publication-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  for (const name of ["src", "package.json", "astro.config.mjs", "tsconfig.json", "tsconfig.base.json"]) {
    await cp(join(project, name), join(cwd, name), { recursive: true });
  }
  await mkdir(join(cwd, "node_modules"));
  for (const name of await readdir(join(project, "node_modules"))) {
    if (!name.startsWith(".")) await symlink(join(project, "node_modules", name), join(cwd, "node_modules", name), "dir");
  }
  const read = (path: string) => readFile(join(cwd, "dist", path), "utf8");
  async function build(source: "api" | "staging", current: typeof original, previous: typeof original) {
    await execute(process.execPath, ["node_modules/astro/bin/astro.mjs", "build", "--silent"], {
      cwd, timeout: 35_000, env: {
        PATH: process.env.PATH, HOME: cwd, ASTRO_TELEMETRY_DISABLED: "1", VERCEL_ENV: "production",
        CONTENT_SOURCE: source, API_ORIGIN: "http://127.0.0.1:" + address.port, STAGING_CONTENT_SECRET: secret,
        PUBLIC_WORKSPACE: "test", PUBLIC_SITE: "journal", PUBLIC_MEDIA_ORIGIN: "https://media.example", VITE_SITE_URL: canonicalOrigin
      }
    });
    const marker = source === "api" ? "three-acts-publication.json" : "three-acts-staging.json";
    const content = source === "api" ? live : staged;
    const deployed = JSON.parse(await read(marker));
    assert.equal(deployed.revision, content.revision);
    if (source === "api") assert.equal(deployed.canonicalOrigin, canonicalOrigin);
    assert.deepEqual(JSON.parse(await readFile(join(cwd, ".vercel/output/static", marker), "utf8")), deployed);
    const path = "/blog/" + current.slug;
    const article = await read(path + "/index.html");
    assert.ok(article.includes(current.title) && article.includes("https://journal.example" + path));
    const modified = content.collections.articles[0].modifiedAt;
    assert.ok(article.includes(`"dateModified":"${modified}"`) && article.includes(`"datePublished":"${timestamp}"`));
    assert.ok((await read("blog/related/index.html")).includes(`"dateModified":"${timestamp}"`));
    await assert.rejects(read("blog/" + previous.slug + "/index.html"), { code: "ENOENT" });
    for (const directory of ["", "blog", "authors/alex", "blog/category/release-notes", "changelog", "blog/related"]) {
      const html = await read(join(directory, "index.html"));
      assert.ok(html.includes(current.title) && html.includes(`href="${path}"`), directory + " must link the current article");
      assert.ok(!html.includes(previous.title) && !html.includes(previous.slug), directory + " still references the old article");
      assert.ok(html.includes(related.title), directory + " lost the unselected live story");
    }
    if (source === "api") {
      const sitemap = await read("sitemap.xml");
      for (const [url, date] of [[path, modified], ["/blog/related", timestamp]]) {
        const entry = sitemap.split("</url>").find(item => item.includes(url + "</loc>"));
        assert.ok(entry?.includes(`<lastmod>${date}</lastmod>`), url + " has an incorrect publication date");
      }
      for (const file of ["sitemap.xml", "llms.txt"]) {
        const text = await read(file);
        assert.ok(text.includes(path) && !text.includes(previous.slug), file);
      }
    }
  }

  await build("api", original, edited);
  await build("staging", edited, original);
  live = snapshot(edited);
  await build("api", edited, original);

  // Even if the public endpoint accidentally returns the other working copy,
  // fail the production build before a draft can enter the rebuilt site.
  const other = live.collections.articles[1];
  other.publishStatus = "draft";
  other.values.title = "Private draft of the related story";
  await assert.rejects(build("api", edited, original), /published content endpoint returned an unpublished record/);
});
