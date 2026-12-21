import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { writePageRoutes } from "../src/content/page-routes.ts";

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
