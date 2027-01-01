import assert from "node:assert/strict";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pathToFileURL } from "node:url";
import { buildRedirects, verifyArticleRedirects } from "../src/content/article-redirects";
import type { StagingSnapshot } from "../src/content/staging";
import { defaultDemoCapabilities } from "../src/site-capabilities";

const site = "https://studio.example";
const article = {
  id: "a", createdAt: "2026-01-10T08:00:00Z", modifiedAt: "2026-01-10T08:00:00Z", publishStatus: "published" as const,
  values: { slug: "studio", title: "Studio notes", previousSlugs: '["notes"]' }
};
const snapshot: StagingSnapshot = {
  site: "test/main", revision: "79d90392-5103-43f9-85e8-a4839ae93784",
  collections: { articles: [article] }, redirects: []
};

test("a frozen release rejects cycles through aliases and refuses to cover another article", async () => {
  const rule = { sourcePath: "blog/studio", targetUrl: site + "/blog/notes/?from=test", statusCode: 301 as const, permanent: true };
  await assert.rejects(buildRedirects({}, defaultDemoCapabilities, site, { ...snapshot, redirects: [rule] }), /Redirect loop/);
  const other = { ...article, id: "b", values: { slug: "notes", title: "Other" } };
  await assert.rejects(buildRedirects({}, defaultDemoCapabilities, site, {
    ...snapshot, collections: { articles: [article, other] }
  }), /would hide article “Other”/);
});

test("a failed build can retry the same revision only when both files match", async (t) => {
  const directory = await mkdtemp(join(tmpdir(), "article-redirects-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const { redirects, moves } = await buildRedirects({}, defaultDemoCapabilities, site, snapshot);
  assert.deepEqual(redirects, { "/blog/notes": { status: 301, destination: "/blog/studio" } });
  const verify = () => verifyArticleRedirects(pathToFileURL(directory + "/"), moves);
  await assert.rejects(verify(), { code: "ENOENT" });
  for (const slug of ["notes", "studio"]) await mkdir(join(directory, "blog", slug), { recursive: true });
  const old = join(directory, "blog/notes/index.html");
  const next = join(directory, "blog/studio/index.html");
  await writeFile(old, '<meta http-equiv="refresh" content="0;url=/blog/wrong">');
  await assert.rejects(verify(), /Missing redirect/);
  await writeFile(old, '<meta http-equiv="refresh" content="0;url=/blog/studio">');
  await writeFile(next, '<link rel="canonical" href="https://studio.example/blog/wrong">');
  await assert.rejects(verify(), /Missing article/);
  await writeFile(next, '<link rel="canonical" href="https://studio.example/blog/studio">');
  await verify();
});

test("a redirect from an address with a query reaches the build beside the others", async () => {
  const rule = (sourcePath: string, targetUrl: string) => ({ sourcePath, targetUrl, statusCode: 301 as const, permanent: true });
  const { rules } = await buildRedirects({}, defaultDemoCapabilities, site, {
    ...snapshot, redirects: [rule("old", "/about"), rule("café", "/about"), rule("news/index.php?p=1", "about"), rule("?p=2", "https://other.example/x"), rule("?p=3", "")]
  });
  assert.deepEqual(rules.map(({ sourcePath, targetUrl }) => [sourcePath, targetUrl]), [
    ["/blog/notes", "/blog/studio"], ["/old", "/about"], ["/caf%C3%A9", "/about"], ["news/index.php?p=1", "/news/about"], ["?p=2", "https://other.example/x"]
  ]);
});
