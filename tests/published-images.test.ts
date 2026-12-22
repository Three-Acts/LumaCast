import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { resolvePublishedImages } from "../src/content/published-images";

const media = "https://client-images.example.org";
const env = { PUBLIC_WORKSPACE: "client", PUBLIC_SITE: "website", PUBLIC_MEDIA_ORIGIN: media, API_ORIGIN: "https://api.example.com", CONTENT_SOURCE: "api" };
const id = "2bbc5855-ff26-48ac-b2a1-e7d5de79c6d5";
const original = "/media/cover_" + id + ".webp";
const current = "/media/new_" + id + ".png";
const stage = "/media/stage_" + id + ".svg";
const legacy = "/client/sites/website/cms-assets/media_library/file/" + id + "/name.png";

test("the same build input resolves separately for live and staging, including legacy, CSS, metadata and query strings", async t => {
  const root = await mkdtemp(join(tmpdir(), "published-images-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = pathToFileURL(root + "/");
  const html = new URL("index.html", dir);
  const css = new URL("site.css", dir);
  const contents = (a: string, b: string) => '<img srcset="' + media + a + '?w=50 1x, ' + media + b + ' 2x"><meta content="' + media + a + '#test"><img src="https://other.example.org' + original + '">';
  const reset = async () => {
    await writeFile(html, contents(original, legacy));
    await writeFile(css, "url(" + media + original + ")");
  };
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    calls++;
    const req = new Request(input, init);
    assert.equal(req.method, "POST");
    assert.equal(req.url, env.API_ORIGIN + "/api/site/media");
    assert.deepEqual(new Set((await req.json()).paths), new Set([original, legacy]));
    return Response.json({ ok: true, data: { site: "client/website", files: { [original]: current, [legacy]: current } } });
  });
  await reset();
  await resolvePublishedImages(dir, env);
  assert.equal(await readFile(html, "utf8"), contents(current, current));
  assert.equal(await readFile(css, "utf8"), "url(" + media + current + ")");
  await reset();
  const staging = { ...env, CONTENT_SOURCE: "staging" };
  const snapshot = { site: "client/website", revision: id, collections: {}, redirects: [] };
  await resolvePublishedImages(dir, staging, snapshot);
  assert.equal(await readFile(html, "utf8"), contents(original, legacy));
  await resolvePublishedImages(dir, staging, { ...snapshot, media: { [original]: stage } });
  assert.equal(await readFile(html, "utf8"), contents(stage, legacy));
  assert.equal(calls, 1);
  await reset();
  await assert.rejects(resolvePublishedImages(dir, staging, { ...snapshot, media: { [original]: "//other.example.org/x" } }), /Invalid published/);
  await assert.rejects(resolvePublishedImages(dir, staging, { ...snapshot, site: "client/other" }), /staging site/);
});
