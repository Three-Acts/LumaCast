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
const current = "/images/new_" + id + ".png";
const stage = "/images/stage_" + id + ".svg";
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

test("replaced PDFs, videos and other files follow the publish on live and staging", async t => {
  const root = await mkdtemp(join(tmpdir(), "published-files-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = pathToFileURL(root + "/");
  const html = new URL("index.html", dir);
  const next = "9d0c5a51-6e2c-4b0f-8d8a-0a1f7f0a2b11";
  // A file from an earlier folder can be replaced by one in the folder for its type.
  const pairs = [
    ["files/price-list", "files", "pdf"], ["videos/tour", "videos", "mp4"], ["audio/jingle", "audio", "mp3"],
    ["pdf/menu", "files", "pdf"], ["media/rates", "files", "csv"]
  ].map(([name, folder, ext]) => [`/${name}_${id}.${ext}`, `/${folder}/new-2027_${next}.${ext}`]);
  const files = Object.fromEntries(pairs);
  const contents = (index: 0 | 1) =>
    pairs.map((pair) => `<a href="${media}${pair[index]}#page=2">Open</a><video src="${media}${pair[index]}"></video>`).join("");
  t.mock.method(globalThis, "fetch", async (_url: unknown, init?: RequestInit) => {
    assert.deepEqual(JSON.parse(String(init?.body)).paths.sort(), Object.keys(files).sort());
    return Response.json({ ok: true, data: { site: "client/website", files } });
  });
  await writeFile(html, contents(0));
  await resolvePublishedImages(dir, env);
  assert.equal(await readFile(html, "utf8"), contents(1));
  await writeFile(html, contents(0));
  await resolvePublishedImages(dir, { ...env, CONTENT_SOURCE: "staging" },
    { site: "client/website", revision: id, collections: {}, redirects: [], media: files });
  assert.equal(await readFile(html, "utf8"), contents(1));
});

test("a redirect to a replaced file sends visitors to the published replacement, even when no page links to it", async t => {
  const root = await mkdtemp(join(tmpdir(), "published-redirects-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = pathToFileURL(root + "/");
  const old = `/pdf/brochure_${id}.pdf`;
  const next = "/files/brochure-2027_9d0c5a51-6e2c-4b0f-8d8a-0a1f7f0a2b11.pdf";
  const rule = (sourcePath: string, targetUrl: string) => ({ sourcePath, targetUrl, statusCode: 301 as const, permanent: true });
  const rules = [rule("brochure", `${media}${old}?download=1`), rule("old", "/about"), rule("other", `https://elsewhere.example${old}`)];
  const expected = [`${media}${next}?download=1`, "/about", `https://elsewhere.example${old}`];
  const lookup = t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, data: { site: "client/website", files: { [old]: next } } }));
  const live = await resolvePublishedImages(dir, env, undefined, rules);
  assert.deepEqual(live.map(({ targetUrl }) => targetUrl), expected);
  assert.deepEqual(live.map(({ sourcePath }) => sourcePath), ["brochure", "old", "other"]);
  const staged = await resolvePublishedImages(dir, { ...env, CONTENT_SOURCE: "staging" },
    { site: "client/website", revision: id, collections: {}, redirects: [], media: { [old]: next } }, rules);
  assert.deepEqual(staged.map(({ targetUrl }) => targetUrl), expected);
  assert.equal(lookup.mock.callCount(), 1);
  assert.deepEqual(await resolvePublishedImages(dir, { ...env, CONTENT_SOURCE: "mock" }, undefined, rules), rules);
});
