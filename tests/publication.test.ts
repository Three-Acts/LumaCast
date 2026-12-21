import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { buildProfile, startPublicationCheck } from "../src/content/publication";

test("explicit releases require published content, identity and an HTTPS canonical without breaking local demos", () => {
  assert.deepEqual(buildProfile({}), { production: false, site: "https://example.com" });
  const env = { THREE_ACTS_RELEASE: "1", PUBLIC_WORKSPACE: "client", PUBLIC_SITE: "shop", VITE_SITE_URL: "https://shop.example/" };
  assert.throws(() => buildProfile(env), /CONTENT_SOURCE=api/);
  for (const CONTENT_SOURCE of ["mock", "staging", "draft"]) assert.throws(() => buildProfile({ ...env, CONTENT_SOURCE }), /CONTENT_SOURCE=api/);
  const configured = { ...env, CONTENT_SOURCE: "api" };
  assert.throws(() => buildProfile({ ...configured, PUBLIC_SITE: "" }), /PUBLIC_SITE/);
  for (const VITE_SITE_URL of ["", "http://shop.example", "https://shop.example/path", "https://secret@shop.example"]) {
    assert.throws(() => buildProfile({ ...configured, VITE_SITE_URL }), /VITE_SITE_URL/);
  }
  assert.deepEqual(buildProfile(configured), { production: true, site: "https://shop.example" });
  assert.equal(buildProfile({ VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "shop.example", CONTENT_SOURCE: "api" }).site, "https://shop.example");
});

test("production checks both canonical reads, while preview aliases can differ", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "canonical-check-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + "/");
  const env = { PUBLIC_WORKSPACE: "client", PUBLIC_SITE: "shop", CONTENT_API_ORIGIN: "https://content.example.test" };
  const marker = {
    site: "client/shop", revision: "170ed337-cdf4-4741-8db4-fb9f9221ba39",
    featureDigest: "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
    canonicalOrigin: "https://shop.example"
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, data: marker }));
  await assert.rejects(startPublicationCheck(env, [], "https://old.example"), /shop\.example.*old\.example.*VITE_SITE_URL/);
  const finish = await startPublicationCheck(env, [], marker.canonicalOrigin);
  marker.canonicalOrigin = "https://other.example";
  await assert.rejects(finish(output), /other\.example.*shop\.example.*VITE_SITE_URL/);
  const file = join(dir, "three-acts-publication.json");
  await assert.rejects(readFile(file), { code: "ENOENT" });
  await (await startPublicationCheck(env, []))(output);
  assert.equal(JSON.parse(await readFile(file, "utf8")).canonicalOrigin, undefined);
  await (await startPublicationCheck(env, [], marker.canonicalOrigin))(output);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), marker);
});

test("the static marker identifies one website and one unchanged shared publication", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "site-check-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = pathToFileURL(dir + "/");
  const marker = {
    featureDigest: "560069c061b47f38682b7cffe72d74d097d39180b8bbd4a2195cb0e6e1946c54",
    site: "client/portal", revision: "170ed337-cdf4-4741-8db4-fb9f9221ba39",
    sharedContent: { sourceSite: "shop", revision: "9bf39952-de28-4b65-b249-4f90c7651a61" }
  };
  const env = { PUBLIC_WORKSPACE: "client", PUBLIC_SITE: "portal", CONTENT_API_ORIGIN: "https://content.example.test" };
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    assert.equal(url, env.CONTENT_API_ORIGIN + "/api/site/revision");
    assert.equal(init.cache, "no-store");
    assert.equal(new Headers(init.headers).get("X-Site"), "portal");
    return Response.json({ ok: true, data: { ...marker, unrelated: "discard" } });
  });
  await assert.rejects(startPublicationCheck(env, []), /features differ/);
  const first = await startPublicationCheck(env, ["forms", "auth"]);
  marker.sharedContent.revision = "faf864db-e9e2-427a-b674-c911b39092ec";
  await assert.rejects(first(output), /changed while/);
  const file = join(dir, "three-acts-publication.json");
  await assert.rejects(readFile(file), { code: "ENOENT" });
  const second = await startPublicationCheck(env, ["forms", "auth"]);
  await second(output);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), marker);
  const third = await startPublicationCheck(env, ["auth", "forms"]);
  marker.featureDigest = "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945";
  await assert.rejects(third(output), /features differ/);
  const editorial = await startPublicationCheck(env, []);
  await editorial(output);
  assert.deepEqual(JSON.parse(await readFile(file, "utf8")), marker);
  marker.site = "client/other";
  await assert.rejects(startPublicationCheck(env, ["forms", "auth"]), /website/);
});
