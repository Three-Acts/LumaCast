import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readStaging } from "../src/content/staging";

const execute = promisify(execFile);
const astro = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));
const project = fileURLToPath(new URL("..", import.meta.url));
const secret = "x".repeat(44);
const env = { PUBLIC_WORKSPACE: "test", PUBLIC_SITE: "launch", STAGING_CONTENT_SECRET: secret };
const marker = { site: "test/launch", revision: "909e381c-e0a9-46c6-875d-0a9ee20828ff" };
const timestamp = "2026-12-12T08:00:00Z";
const fixture = {
  ...marker,
  collections: {
    articles: [{
      id: "journal", publishStatus: "published", createdAt: timestamp, modifiedAt: timestamp,
      values: { title: "New journal address", slug: "new", previousSlugs: '["old"]', publishedAt: timestamp, body: "A reviewed move." }
    }],
    "site-settings": [{
      id: "settings", publishStatus: "published", createdAt: timestamp, modifiedAt: timestamp,
      values: { siteName: "Staged Example", allowIndexing: true, analyticsProvider: "plausible", analyticsId: "live.example" }
    }],
    "page-settings": [{
      id: "home", publishStatus: "published", createdAt: timestamp, modifiedAt: timestamp,
      values: { pagePath: "/", pageName: "Home", metaTitle: "This is staged" }
    }]
  },
  redirects: [{ sourcePath: "/previous", targetUrl: "/about", statusCode: 301, permanent: true }]
};

test("managed staging rejects a newer snapshot between review and build", async (t) => {
  const request = { ...env, API_ORIGIN: "https://api.example", SOURCE_STAGING_REVISION: marker.revision, VERCEL_DEPLOYMENT_ID: "dpl_example" };
  const response = t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    assert.equal(new Headers(init?.headers).get("x-staging-deployment"), "dpl_example");
    return Response.json({ ok: true, data: fixture });
  });
  assert.equal((await readStaging(request)).revision, marker.revision);
  response.mock.mockImplementation(async () => Response.json({ ok: true, data: { ...fixture, revision: crypto.randomUUID() } }));
  await assert.rejects(readStaging(request), /revision changed/);
});

test("staging refuses untrusted origins, short credentials, drafts and snapshots from any other site", async (t) => {
  const api = { ...env, API_ORIGIN: "https://api.example" };
  const stagingFetch = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, data: { ...fixture, site: "test/main" } }));
  for (const API_ORIGIN of ["", "http://api.example", "https://api.example/path", "https://auth@api.example"]) {
    await assert.rejects(readStaging({ ...env, API_ORIGIN }));
  }
  await assert.rejects(readStaging({ ...api, STAGING_CONTENT_SECRET: "short" }));
  assert.equal(stagingFetch.mock.callCount(), 0);
  await assert.rejects(readStaging(api), /Invalid staging snapshot/);
  const [url, init] = stagingFetch.mock.calls[0].arguments;
  assert.equal(url, "https://api.example/api/site/staging");
  assert.equal(init.redirect, "error");
  assert.equal(init.credentials, "omit");
  assert.equal(init.cache, "no-store");
  stagingFetch.mock.mockImplementation(async () => Response.json({ ok: true, data: { ...fixture, collections: { articles: [{ publishStatus: "draft" }] } } }));
  await assert.rejects(readStaging(api), /Invalid staging snapshot/);
  stagingFetch.mock.mockImplementation(async () => Response.json({ ok: false, error: { message: "No stage", code: "not_found" } }, { status: 404 }));
  await assert.rejects(readStaging(api), /No stage/);
});

test("Astro uses one staged revision for redirects and pages without shipping credentials, analytics or a live marker", { timeout: 90_000 }, async (t) => {
  const calls: string[] = [];
  const server = createServer((req, res) => {
    const path = req.url;
    calls.push(String(path));
    const scoped = req.headers["x-workspace"] === "test" && req.headers["x-site"] === "launch";
    const data = path === "/api/site/staging" && req.headers["x-staging-secret"] === secret ? fixture
      : path === "/api/site/features" && !req.headers["x-staging-secret"] ? { features: ["forms", "analytics"] } : undefined;
    if (!scoped || !data) return res.writeHead(403).end();
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ ok: true, data }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const root = join(project, ".astro");
  await mkdir(root, { recursive: true });
  const sandbox = await mkdtemp(join(root, "staging-tests-"));
  t.after(() => rm(sandbox, { recursive: true, force: true }));
  const outDir = join(sandbox, "dist");
  await execute(process.execPath, [astro, "build", "--outDir", outDir], {
    cwd: project,
    timeout: 60_000,
    env: {
      ...process.env, ...env, ASTRO_TELEMETRY_DISABLED: "1", CONTENT_SOURCE: "staging",
      STAGING_INTERACTIONS: "", CONTENT_API_ORIGIN: "https://unused.invalid",
      API_ORIGIN: "http://127.0.0.1:" + address.port, PUBLIC_API_URL: "", SITE_FEATURES: undefined, SITE_PRESET: undefined,
      PUBLIC_MEDIA_ORIGIN: "https://media.example", VITE_SITE_URL: "https://staged.example", VERCEL_ENV: "production"
    }
  });
  assert.deepEqual(calls.sort(), ["/api/site/features", "/api/site/staging"]);
  assert.deepEqual(JSON.parse(await readFile(join(outDir, "three-acts-staging.json"), "utf8")), marker);
  await assert.rejects(readFile(join(outDir, "three-acts-publication.json")), { code: "ENOENT" });
  await assert.rejects(readFile(join(outDir, "sitemap.xml")), { code: "ENOENT" });
  const home = await readFile(join(outDir, "index.html"), "utf8");
  assert.match(home, /This is staged/);
  assert.match(home, /name="robots" content="noindex,nofollow"/);
  assert.doesNotMatch(home, /data-site-analytics/);
  assert.match(await readFile(join(outDir, "previous", "index.html"), "utf8"), /\/about/);
  assert.match(await readFile(join(outDir, "blog/old/index.html"), "utf8"), /http-equiv="refresh" content="0;url=\/blog\/new\/?"/);
  assert.match(await readFile(join(outDir, "blog/new/index.html"), "utf8"), /New journal address/);
  let hasGuard = false;
  for (const item of await readdir(outDir, { recursive: true, withFileTypes: true })) {
    if (!item.isFile()) continue;
    const contents = await readFile(join(item.parentPath, item.name), "utf8");
    assert.ok(!contents.includes(secret) && !contents.includes("x-staging-secret"), item.name);
    if (item.name.endsWith(".js")) {
      assert.ok(!contents.includes("This is staged"), item.name);
      if (contents.includes("staging_read_only")) hasGuard = true;
    }
  }
  assert.ok(hasGuard, "default staging clients reject live operations");
});
