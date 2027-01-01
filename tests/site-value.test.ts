import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { launchChromium } from "../scripts/launch-chromium.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const origin = "https://school.example.test";
const privateText = "Member document for Sam";
const exposed = "Public opening times";
const sessionKey = "three-acts:session:v1:/api:cedar/courses";

test("the live endpoint has a narrow hosted rewrite and stays off read-only staging", async () => {
  const hosted = async (source: string) => {
    const { stdout } = await promisify(execFile)(process.execPath, ["--import", "tsx", "--input-type=module", "-e",
      "import {config} from './vercel.ts'; console.log(JSON.stringify(config.rewrites))"
    ], { cwd: root, env: { ...process.env, API_ORIGIN: origin, CONTENT_SOURCE: source, STAGING_INTERACTIONS: "" } });
    return JSON.parse(stdout) as { source: string; destination: string }[];
  };
  const live = (await hosted("api")).filter(route => route.source.startsWith("/api/site/live"));
  assert.deepEqual(live, [{ source: "/api/site/live/:key", destination: origin + "/api/site/live/:key" }]);
  assert.deepEqual(await hosted("staging"), []);
});

test("a static Astro page reads private and changing data only in the right visible session", { timeout: 90_000 }, async t => {
  const scratch = join(root, ".astro");
  await mkdir(scratch, { recursive: true });
  const project = await mkdtemp(join(scratch, "site-value-"));
  t.after(() => rm(project, { recursive: true, force: true }));
  const pages = join(project, "src/pages");
  await mkdir(pages, { recursive: true });
  for (const name of ["bookings.ts", "components", "content/demo/bookings.ts", "lib", "text", "site-capabilities.ts", "styles.css", "theme.css"]) {
    await cp(join(root, "src", name), join(project, "src", name), { recursive: true });
  }
  await writeFile(join(project, "astro.config.mjs"), `
    import react from "@astrojs/react";
    import tailwind from "@tailwindcss/vite";
    export default {
      integrations: [react()],
      vite: { plugins: [tailwind()], define: {
        "import.meta.env.SITE_AUTH": "true",
        "import.meta.env.SITE_READ_ONLY": "false"
      }}
    };
  `);
  await writeFile(join(pages, "course.astro"), `---
import "../styles.css";
import SiteValue from "../components/islands/site-value";
---
<html lang="en">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width" /><title>Course</title></head>
  <body><main class="mx-auto flex max-w-article flex-col gap-xl p-xl">
    <h1 class="text-h2">Course materials</h1>
    <SiteValue client:load source="member" name="class:notes" label="Lesson notes" refreshSeconds={5} />
    <SiteValue client:load source="availability" name="class" label="Places available" refreshSeconds={5} />
    <SiteValue client:load source="live" name="hours" label="Next session" refreshSeconds={5} />
  </main></body>
</html>`);
  await promisify(execFile)(process.execPath, [join(root, "node_modules/astro/bin/astro.mjs"), "build"], {
    cwd: project, timeout: 60_000, env: {
      ...process.env, ASTRO_TELEMETRY_DISABLED: "1", PUBLIC_WORKSPACE: "cedar", PUBLIC_SITE: "courses", PUBLIC_API_URL: ""
    }
  });
  const dist = join(project, "dist");
  const html = await readFile(join(dist, "course/index.html"), "utf8");
  assert.ok(html.includes("Checking") && !html.includes(privateText) && !html.includes(exposed));

  const browser = await launchChromium();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(8000);
  await page.clock.install();
  let signedInReads = 0;
  let liveReads = 0;
  let allowed = true;
  let available = 3;
  let delayPrivate = false;
  const block = Promise.withResolvers<void>();
  const screenshot = async (name: string) => {
    if (process.env.THREE_ACTS_BROWSER_OUT) await page.screenshot({ path: join(process.env.THREE_ACTS_BROWSER_OUT, name + ".png") });
  };
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin) return route.abort();
    if (url.pathname === "/course/") return route.fulfill({ contentType: "text/html", body: html });
    if (url.pathname.startsWith("/_astro/")) return route.fulfill({ path: join(dist, url.pathname) });
    const headers = route.request().headers();
    if (headers["x-site"] !== "courses" || headers["x-workspace"] !== "cedar") errors.push("Incorrect website scope.");
    const ok = (data: object) => route.fulfill({ json: { ok: true, data } });
    if (decodeURIComponent(url.pathname) === "/api/auth/resources/class:notes") {
      signedInReads++;
      if (headers.authorization !== "Bearer member") errors.push("Missing member token.");
      if (!allowed) return route.fulfill({ status: 403, json: { ok: false, error: { code: "forbidden", message: "Access refused." } } });
      if (delayPrivate) await block.promise;
      return ok({ key: "class:notes", content: privateText });
    }
    if (url.pathname === "/api/site/live/class") {
      liveReads++;
      return ok({ key: "class", available, value: "Class", version: liveReads });
    }
    if (url.pathname === "/api/site/live/hours") return ok({ key: "hours", available: null, value: exposed, version: 1 });
    return route.fulfill({ status: 404 });
  });

  const login = (active: boolean) => page.evaluate(({ active, sessionKey }) => {
    if (active) localStorage.setItem(sessionKey, JSON.stringify({
      version: 1, session: { token: "member", expiresAt: "2099-01-01T00:00:00Z",
        user: { scope: "shop", id: "sam", name: "Sam", email: "sam@example.test" } }
    }));
    else localStorage.removeItem(sessionKey);
    window.dispatchEvent(new StorageEvent("storage", { key: sessionKey }));
  }, { active, sessionKey });
  const hidden = (hide: boolean) => page.evaluate(hide => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: hide ? "hidden" : "visible" });
    document.dispatchEvent(new Event("visibilitychange"));
  }, hide);
  const visible = (text: string) => page.getByText(text, { exact: true }).waitFor({ state: "visible" });
  const privateView = page.getByText(privateText, { exact: true });
  const loginLink = page.getByRole("link", { name: /sign in/i });

  await page.goto(origin + "/course/");
  await visible(exposed);
  await visible("3");
  await loginLink.waitFor({ state: "visible" });
  assert.equal(signedInReads, 0);
  assert.equal(await loginLink.getAttribute("href"), "/sign-in?next=%2Fcourse%2F");
  await page.keyboard.press("Tab");
  assert.ok(await loginLink.evaluate(el => el === document.activeElement));
  await screenshot("website-visitor");
  await login(true);
  await visible(privateText);
  await screenshot("website-member");
  available = 0;
  allowed = false;
  await page.clock.fastForward(5100);
  await visible("0");
  await visible("Your account doesn’t have access.");
  assert.equal(await privateView.count(), 0);
  await page.setViewportSize({ width: 320, height: 560 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await screenshot("website-denied-small");
  allowed = true;
  await hidden(true);
  const before = liveReads;
  await page.clock.fastForward(15000);
  assert.equal(liveReads, before);
  await hidden(false);
  await visible(privateText);
  await page.context().setOffline(true);
  await page.getByText("Offline.", { exact: false }).first().waitFor({ state: "visible" });
  assert.equal(await privateView.count(), 0);
  await page.context().setOffline(false);
  await visible(privateText);
  delayPrivate = true;
  const inflight = page.waitForRequest(req => req.url().includes("/resources/"));
  await page.clock.fastForward(5100);
  await inflight;
  await login(false);
  await loginLink.waitFor({ state: "visible" });
  block.resolve();
  await page.clock.fastForward(5100);
  assert.equal(await privateView.count(), 0);
  assert.deepEqual(errors, []);
});
