import assert from "node:assert/strict";
import test from "node:test";
import { categoryFooter, journalFooter, journalImageRecord } from "../src/content/journal";
import { startPublicationCheck } from "../src/content/publication";
import { loadBuildSiteProfile } from "../src/content/site-profile";
import { createSiteContent } from "../src/content/source";
import { projectMediaUrl } from "../src/lib/media";

const env = { CONTENT_SOURCE: "api", CONTENT_API_ORIGIN: "https://api.example.test", PUBLIC_WORKSPACE: "client", PUBLIC_SITE: "reader" };
const origin = "https://cdn.example.test";
const cover = origin + "/client/sites/news/opening.webp";
const portrait = origin + "/client/sites/news/writer.webp";
const rows: Record<string, Record<string, string>> = {
  articles: { title: "Opening", slug: "opening", author: "editor", category: "events", coverImage: JSON.stringify({ src: cover }) },
  authors: { name: "Staff writer", slug: "editor", avatar: portrait },
  "article-categories": { name: "Events", slug: "events" }
};

test("one profiled source supplies the journal and its media, leaving unrelated collections local", async (t) => {
  const calls: string[] = [];
  let retry = false;
  t.mock.method(globalThis, "fetch", async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    assert.equal(new Headers(init?.headers).get("X-Site"), "reader");
    if (path === "/api/site/features") return Response.json({ ok: true, data: { features: [], journalSource: "news" } });
    calls.push(path);
    if (path === "/api/content/collections/faqs/records") return Response.json({ ok: true, data: { total: 0, records: [] } });
    const id = path.split("/").at(-2)!;
    const record = { id, createdAt: "2026-12-01", modifiedAt: "2026-12-01", publishStatus: "published", values: rows[id] };
    const wrongSource = id === "authors" && !retry;
    return Response.json({ ok: true, data: {
      sourceSite: wrongSource ? "shop" : "news", mediaFields: ["avatar", "coverImage"],
      total: wrongSource ? 0 : 1, records: wrongSource ? [] : [record]
    } });
  });
  const profile = await loadBuildSiteProfile(env);
  assert.equal(profile.journalSource, "news");
  const client = createSiteContent({ ...env, JOURNAL_SOURCE_SITE: profile.journalSource });
  await assert.rejects(client.listArticles(), { code: "project_source_mismatch" });
  retry = true;
  const [articles, authors, categories] = await Promise.all([client.listArticles(), client.listAuthors(), client.listArticleCategories()]);
  assert.equal((await client.getArticle("opening"))?.title, "Opening");
  assert.equal(await client.getArticle("missing"), null);
  assert.equal(articles[0].authorSlug, authors[0].slug);
  assert.equal(articles[0].categorySlug, categories[0].slug);
  const all = { label: "All posts", href: "/blog" };
  const group = { title: "News", links: [all, { label: "Old", href: "/blog/category/old" }, { label: "More", href: "/blog/category/more" }] };
  assert.deepEqual(journalFooter([group], categories)[0].links, [all, { label: "Events", href: "/blog/category/events" }]);
  assert.deepEqual(journalFooter([group], [])[0].links, [all]);
  assert.equal(group.links.length, 3);
  for (const image of [articles[0].coverImage!, authors[0].avatar!]) {
    const record = journalImageRecord(image)!;
    assert.equal(projectMediaUrl(record, image.src, origin, "client", "reader"), image.src);
    assert.equal(journalImageRecord({ ...image }), undefined);
    assert.equal(projectMediaUrl(record, image.src, origin, "client", "sibling"), undefined);
  }
  assert.equal(calls.length, 4);
  assert.ok(calls.every((path) => path.startsWith("/api/content/project/collections/")));
  assert.deepEqual(await client.listFaqs(), []);
});

test("disabling the journal invalidates an in-progress build even with identical content revisions", async (t) => {
  const sharedContent = { sourceSite: "news", revision: "9bf39952-de28-4b65-b249-4f90c7651a61", journal: true as boolean | undefined };
  const marker = {
    site: "client/reader", revision: "170ed337-cdf4-4741-8db4-fb9f9221ba39",
    featureDigest: "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945", sharedContent
  };
  t.mock.method(globalThis, "fetch", async () => Response.json({ ok: true, data: marker }));
  await assert.rejects(startPublicationCheck(env, []), /shared journal changed/);
  const finish = await startPublicationCheck({ ...env, JOURNAL_SOURCE_SITE: "news" }, []);
  sharedContent.journal = undefined;
  await assert.rejects(finish(new URL("https://unused.example.test/")), /shared journal changed/);
});

test("footer category links are to categories that exist", () => {
  const all = { label: "Everything", href: "/shop" };
  const slot = (label: string, slug: string) => ({ label, href: `/shop/category/${slug}` });
  const groups = [
    { title: "Shop", links: [all, slot("Apps", "apps"), slot("Licences", "licenses"), slot("Bundles", "bundles")] },
    { title: "Topics", links: [slot("Guides", "guides")] }
  ];
  const footer = (names: [string, string][]) => categoryFooter(groups, {
    "/shop/category": names.map(([name, slug]) => ({ name, slug })), "/blog/category": []
  });

  // The template's own names stay while their categories do.
  assert.deepEqual(footer([["Apps", "apps"], ["Licenses", "licenses"], ["Bundles", "bundles"], ["Guides", "guides"]]), groups);
  // A renamed category takes the place of the one that went, and no slot points at nothing.
  assert.deepEqual(footer([["Apps", "apps"], ["Café tools", "café"]])[0]!.links, [all, slot("Apps", "apps"), slot("Café tools", "caf%C3%A9")]);
  // With no categories, a column holding nothing else is left out.
  assert.deepEqual(footer([]), [{ title: "Shop", links: [all] }]);
});
