import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { createServer } from "node:http";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { inspect, promisify } from "node:util";
import { loadBuildSiteProfile } from "../src/content/site-profile";
import { declaredSiteCapabilities, runtimeApiPattern } from "../src/site-capabilities";

const execute = promisify(execFile);
const astro = fileURLToPath(new URL("../node_modules/astro/bin/astro.mjs", import.meta.url));
const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const authRoutes = ["account", "sign-in", "sign-up"];
const shopRoutes = ["shop", "cart", "checkout", "checkout/complete", "licenses", "refunds"];

async function hasPage(outDir: string, route: string): Promise<boolean> {
  const path = join(outDir, route, "index.html");
  try {
    return (await stat(path)).isFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return false;
  }
}

test("Astro profiles generate only the selected routes, links and client bundles", { timeout: 240_000 }, async () => {
  // Astro otherwise puts intermediate files in a shared directory when
  // the output is outside the project. Keep the test builds independent.
  const scratchDir = join(projectRoot, ".astro");
  await mkdir(scratchDir, { recursive: true });
  const root = await mkdtemp(join(scratchDir, "preset-tests-"));
  try {
    const profiles = [
      { name: "marketing", SITE_PRESET: "marketing" },
      { name: "authenticated", SITE_PRESET: "authenticated" },
      { name: "full", SITE_PRESET: "full" },
      { name: "guest-shop", SITE_FEATURES: "commerce" },
      { name: "private-portal", SITE_FEATURES: "auth,order-history" },
      { name: "static-only", SITE_FEATURES: "" }
    ];
    for (const { name, ...env } of profiles) {
      const profile = declaredSiteCapabilities(env);
      assert.ok(profile);
      const outDir = join(root, name);
      await execute(process.execPath, [astro, "build", "--outDir", outDir], {
        cwd: projectRoot,
        timeout: 60_000,
        env: {
          ...process.env,
          ASTRO_TELEMETRY_DISABLED: "1",
          SITE_PRESET: undefined,
          SITE_FEATURES: undefined,
          ...env,
          CONTENT_SOURCE: "mock",
          API_ORIGIN: "",
          PUBLIC_API_URL: "",
          VITE_SITE_URL: "https://example.com",
          PUBLIC_WORKSPACE: "",
          PUBLIC_SITE: "",
          PUBLIC_MEDIA_ORIGIN: "",
          VERCEL_ENV: ""
        }
      });

      for (const route of authRoutes) {
        assert.equal(await hasPage(outDir, route), profile.auth, `${name} /${route}`);
      }
      for (const route of shopRoutes) {
        assert.equal(await hasPage(outDir, route), profile.commerce, `${name} /${route}`);
      }

      const home = await readFile(join(outDir, "index.html"), "utf8");
      const sitemap = await readFile(join(outDir, "sitemap.xml"), "utf8");
      const jsFiles = (await readdir(join(outDir, "_astro"))).filter((file) => file.endsWith(".js"));
      assert.match(home, /client website template/i);
      assert.equal(/newsletter-form\.[\w-]+\.js/.test(home), profile.forms, name);
      assert.equal(jsFiles.some((file) => /^(newsletter|contact|inquiry)-form\./.test(file)), profile.forms, name);
      assert.equal(jsFiles.some((file) => file.startsWith("site-analytics.")), profile.analytics, name);
      assert.equal(home.includes('href="/shop"'), profile.commerce, name);
      assert.equal(/<loc>[^<]+\/shop(?:\/|<)/.test(sitemap), profile.commerce, name);
      assert.equal(jsFiles.some((file) => file.startsWith("cart-button.")), profile.commerce, name);
      assert.equal(jsFiles.some((file) => file.startsWith("account-link.")), profile.auth, name);

      assert.equal(await hasPage(outDir, "contact"), true, name);
      assert.equal(await hasPage(outDir, "agencies"), true, name);

      if (!profile.auth) {
        const browserCode = await Promise.all(
          jsFiles.map((file) => readFile(join(outDir, "_astro", file), "utf8"))
        );
        assert.ok(browserCode.every((code) => !code.includes("three-acts:session")), name);
      }
    }
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("profiles use API settings for the routed website and reject disagreement", async (t) => {
  const requests: Array<{ path: string | undefined; workspace: string | undefined; site: string | undefined }> = [];
  let status = 200;
  let features = ["auth", "order-history"];
  const server = createServer((request, response) => {
    requests.push({
      path: request.url,
      workspace: request.headers["x-workspace"] as string | undefined,
      site: request.headers["x-site"] as string | undefined
    });
    const envelope = status === 200
      ? { ok: true, data: { features } }
      : { ok: false, error: { code: "fixture_error", message: "not available" } };
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(envelope));
  });
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const env = { CONTENT_SOURCE: "api", API_ORIGIN: origin, PUBLIC_WORKSPACE: "cedar", PUBLIC_SITE: "portal" };

  const resolved = await loadBuildSiteProfile(env);
  assert.deepEqual(resolved.features, ["auth", "order-history"]);
  assert.deepEqual(requests, [{ path: "/api/site/features", workspace: "cedar", site: "portal" }]);
  assert.equal(runtimeApiPattern(resolved), "auth|shop/orders");
  assert.equal((await loadBuildSiteProfile({ ...env, SITE_FEATURES: "order-history,auth" })).forms, false);
  assert.deepEqual((await loadBuildSiteProfile({ ...env, CONTENT_SOURCE: "mock" })).features, resolved.features);
  assert.equal((await loadBuildSiteProfile({ CONTENT_SOURCE: "mock", API_ORIGIN: origin }, true)).orderHistory, true);
  assert.equal(requests.at(-1)?.workspace, undefined);
  status = 400;
  await assert.rejects(
    () => loadBuildSiteProfile({ CONTENT_SOURCE: "mock", API_ORIGIN: origin }, true),
    /Could not load website capabilities for the unscoped website/
  );
  status = 200;
  await assert.rejects(() => loadBuildSiteProfile({ ...env, SITE_PRESET: "full" }), /capability mismatch/);
  await assert.rejects(
    () => loadBuildSiteProfile({ ...env, API_ORIGIN: undefined, CONTENT_API_ORIGIN: origin }),
    /CONTENT_API_ORIGIN is build-only/
  );
  features = ["unknown-feature"];
  await assert.rejects(() => loadBuildSiteProfile(env), /platform API response/);
  status = 404;
  await assert.rejects(() => loadBuildSiteProfile(env), /Could not load website capabilities/);
});

test("a build that can't reach the API names the address and the cause, and no secrets", async () => {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as { port: number };
  await new Promise<void>((resolve) => server.close(() => resolve()));
  const env = { CONTENT_SOURCE: "api", PUBLIC_WORKSPACE: "cedar" };
  const failure = (from: Parameters<typeof loadBuildSiteProfile>[0]) =>
    loadBuildSiteProfile(from).then(() => assert.fail("The API is not there."), (thrown: Error) => inspect(thrown, { depth: 8 }));

  for (const origin of [`http://127.0.0.1:${port}`, `http://127.0.0.1:${port}/`]) {
    const printed = await failure({ ...env, API_ORIGIN: origin });
    assert.ok(printed.includes(`at http://127.0.0.1:${port}/api `), printed);
    assert.match(printed, /ECONNREFUSED/);
    assert.doesNotMatch(printed, /Check your connection/);
  }
  // Whatever is wrong with an address, none of a secret in it is repeated.
  const host = `127.0.0.1:${port}`;
  for (const origin of [
    `http://builder:hunter2@${host}`, `http://builder:pa/hunter2@${host}`, `http://builder:12/hunter2@${host}`,
    `http://builder:hun#ter2@${host}`, `http://builder:hunter2?x@${host}`, `http://builder:two words hunter2@${host}`,
    `http://builder:hunter2@pa@${host}`, `http://builder:hunter2%40${host}`, `http://${host}/?token=hunter2`, `http://${host}/#hunter2`, `http://${host}/a?key=/hunter2`
  ]) {
    const printed = await failure({ ...env, API_ORIGIN: origin });
    assert.match(printed, /no user name, password, query or #fragment/, origin);
    assert.doesNotMatch(printed, /hunter|ter2|builder|words/, printed);
  }
});
