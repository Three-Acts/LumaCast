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
