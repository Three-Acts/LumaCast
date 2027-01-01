import assert from "node:assert/strict";
import { test } from "node:test";
import { createApiClient } from "@three-acts/sdk";
import { createSiteContent } from "../src/content/source";

test("published content, redirects and runtime calls use the same workspace and site", async (context) => {
  const calls: Array<{ path: string; workspace: string | null; site: string | null }> = [];
  context.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    calls.push({ path: new URL(url).pathname, workspace: headers.get("X-Workspace"), site: headers.get("X-Site") });
    return Response.json({ ok: true, data: { records: [], total: 0, redirects: [] } });
  });

  const origin = "https://api.example.com";
  const content = createSiteContent({
    CONTENT_SOURCE: "api",
    API_ORIGIN: origin,
    PUBLIC_WORKSPACE: "client-1",
    PUBLIC_SITE: "shop"
  });
  await content.listArticles();
  await content.listRedirects();

  const browser = createApiClient({ baseUrl: `${origin}/api`, workspace: "client-1", site: "shop" });
  await browser.apiFetch("/auth/session");
  await browser.apiFetch("/forms/submit", { method: "POST", body: "{}" });
  await browser.apiFetch("/shop/products");

  assert.deepEqual(calls, [
    "/api/content/collections/articles/records",
    "/api/content/redirects",
    "/api/auth/session",
    "/api/forms/submit",
    "/api/shop/products"
  ].map((path) => ({ path, workspace: "client-1", site: "shop" })));
  assert.throws(() => createSiteContent({ CONTENT_SOURCE: "api", API_ORIGIN: origin }), /PUBLIC_WORKSPACE/);
  assert.throws(() => createSiteContent({
    CONTENT_SOURCE: "api",
    API_ORIGIN: origin,
    PUBLIC_WORKSPACE: "client-1",
    PUBLIC_SITE: "../unknown"
  }), /site identifier/);
});

test("a blank CMS leaves template sections empty without masking site or infrastructure errors", async (context) => {
  let status = 404;
  let code = "not_found";
  context.mock.method(globalThis, "fetch", async () => Response.json(
    { ok: false, error: { code, message: "Missing" } }, { status }
  ));
  const make = () => createSiteContent({ CONTENT_SOURCE: "api", API_ORIGIN: "https://api.example.com", PUBLIC_WORKSPACE: "studio" });
  const content = make();
  assert.deepEqual(await content.listArticles(), []);
  assert.equal(await content.getArticle("example"), null);
  assert.deepEqual(await content.listAuthors(), []);
  assert.deepEqual(await content.listArticleCategories(), []);
  assert.deepEqual(await content.listTestimonials(), []);
  assert.deepEqual(await content.listFaqs(), []);
  await assert.rejects(content.listRecords("custom-speakers"), { code });
  await assert.rejects(content.listPageSettings(), { code });
  await assert.rejects(content.getSiteSettings(), { code });
  code = "site_not_found";
  await assert.rejects(make().listArticles(), { code });
  status = 503;
  code = "unavailable";
  await assert.rejects(make().listTestimonials(), { code });
});

test("every response carries safe default headers and can still be framed", async () => {
  const { config } = await import("../vercel.ts");
  const [rule] = config.headers ?? [];
  assert.equal(rule?.source, "/(.*)");
  const headers = new Map(rule?.headers.map(({ key, value }) => [key.toLowerCase(), value]));
  assert.equal(headers.get("x-content-type-options"), "nosniff");
  assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
  assert.equal(headers.get("permissions-policy"), "camera=(), microphone=(), geolocation=()");
  assert.ok(!headers.has("x-frame-options") && !headers.has("content-security-policy"));
});
