import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublishedContent } from "@three-acts/sdk/content";
import { once, onceBy } from "../src/content/loader-cache";

test("article list and slug reads recover in the same build after one failed request", async () => {
  let requests = 0;
  const content = createPublishedContent({
    origin: "https://api.example.com", workspace: "demo",
    fetch: async () => {
      if (++requests === 1) {
        return Response.json({ ok: false, error: { code: "unavailable", message: "Offline" } }, { status: 503 });
      }
      const article = {
        id: "a", publishStatus: "published", createdAt: "2026-12-01", modifiedAt: "2026-12-02",
        values: { slug: "today", title: "Back online" }
      };
      return Response.json({ ok: true, data: { total: 1, records: [article] } });
    }
  });
  const articles = once(() => content.listArticles());
  const article = onceBy((slug: string) => content.getArticle(slug));
  const list = articles();
  const detail = article("today");
  assert.equal(articles(), list);
  assert.equal(article("today"), detail);
  const [a, b] = await Promise.allSettled([list, detail]);
  assert.equal(a.status, "rejected");
  assert.equal(b.status, "rejected");
  assert.equal(a.reason, b.reason);
  assert.equal(a.reason.status, 503);
  assert.equal(requests, 1);

  const retryList = articles();
  const retryDetail = article("today");
  assert.equal(articles(), retryList);
  assert.equal(article("today"), retryDetail);
  const [all, found] = await Promise.all([retryList, retryDetail]);
  assert.equal(found?.title, "Back online");
  assert.deepEqual(all, [found]);
  assert.equal(articles(), retryList);
  assert.equal(article("today"), retryDetail);
  assert.equal(requests, 2);
});

test("retry leaves other slugs and known missing results cached", async () => {
  const calls: string[] = [];
  const failure = new Error("Mapping failed");
  const load = onceBy(async (slug: string) => {
    calls.push(slug);
    if (slug === "retry" && calls.length === 3) throw failure;
    return slug === "missing" ? null : slug;
  });
  const other = load("other");
  const missing = load("missing");
  await assert.rejects(load("retry"), (error) => error === failure);
  assert.equal(await load("retry"), "retry");
  assert.equal(load("other"), other);
  assert.equal(load("missing"), missing);
  assert.equal(await missing, null);
  assert.deepEqual(calls, ["other", "missing", "retry", "retry"]);
});
