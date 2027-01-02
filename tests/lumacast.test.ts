import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { keys, launchRevision, prepare, shortcut, type Input } from "../src/luma/model";
import { installerDownload } from "../src/luma/downloads";
import launch from "../src/luma/launch.json";
import guides from "../src/luma/guides.json";
import pages from "../src/luma/pages.json";
import { withDraftBuild, previewIndex } from "../scripts/draft-preview/render.mjs";

const empty: Input = Object.fromEntries(keys.map((key) => [key, []]));
const initial = { ...launch, pages, guides };

test("only the initial empty Source revision may use the LumaCast launch copy", () => {
  assert.equal(prepare(empty, launchRevision).usesLaunchCopy, true);
  assert.equal(prepare(initial, launchRevision).usesLaunchCopy, false);
  assert.equal(prepare(empty, launchRevision).latest.version, "0.6.6");
  assert.throws(() => prepare(empty, "after-withdrawal"), /Missing LumaCast content/);
  assert.throws(() => prepare({ ...empty, guides }, launchRevision), /Missing LumaCast content/);
});

test("withdrawing a guide is safe only after links to it are removed", () => {
  const without = (slug: string) => prepare({ ...initial, guides: guides.filter((g) => g.slug !== slug) });
  const partial = without("troubleshooting");
  assert.equal(partial.guides.length, guides.length - 1);
  assert.equal(partial.paths.includes("/docs/troubleshooting"), false);
  for (const slug of ["cloud", "permissions", "install", "sync"]) {
    assert.throws(() => without(slug), new RegExp("Missing link target /docs/" + slug));
  }
});

test("an unsafe link, a duplicate guide or mismatched release must stop the build", () => {
  const invalid = { ...launch.links[0]!, path: "//example.org" };
  assert.throws(() => prepare({ ...initial, links: [invalid] }), /navigation/);
  assert.throws(() => prepare({ ...initial, guides: [...guides, guides[0]!] }), /slug/);
  const invalidDate = { ...launch.releases[0]!, released: "2026-02-31" };
  assert.throws(() => prepare({ ...initial, releases: [invalidDate] }), /Invalid release/);
  const wrongVersion = { ...launch.downloads[0]!, file: "LumaCast-0.0.0-mac.dmg" };
  assert.throws(() => prepare({ ...initial, downloads: [wrongVersion] }), /filenames/);
  const mixed = { ...launch.downloads[1]!, alternate: launch.downloads[0]!.file };
  assert.throws(() => prepare({ ...initial, downloads: [mixed] }), /filenames/);
  assert.throws(() => prepare({ ...initial, downloads: [launch.downloads[0]!] }), /latest release/);
});

test("shortcuts show the keys of the reader's computer", () => {
  assert.deepEqual(shortcut("Mod+Shift+Z"), { mac: "⇧⌘ Z", other: "Ctrl Shift Z" });
  assert.deepEqual(shortcut("Alt"), { mac: "⌥", other: "Alt" });
  // Control stays Control on a Mac.
  assert.equal(shortcut("Ctrl+Alt+F12").mac, "Ctrl Alt F12");
  assert.equal(shortcut("Shift").mac, "Shift");
});
test("fields left empty in Source count as left out", () => {
  const downloads = launch.downloads.map((item) => ({ alternate: "", size: 0, otherSize: 0, translations: "", ...item }));
  assert.equal(prepare({ ...initial, downloads }).downloads.length, 3);
  assert.throws(() => prepare({ ...initial, downloads: [{ ...downloads[0]!, size: -1 }] }), /download sizes/);
});

test("a platform that the newest release leaves out keeps its last installer", () => {
  const { downloads, latest } = prepare(initial);
  const versions = Object.fromEntries(downloads.map((item) => [item.slug, item.version]));
  assert.deepEqual(versions, { mac: "0.6.4", windows: latest.version, linux: latest.version });
});

test(
  "private guide edits reach the HTML, search index and Source route picker without writing to dist",
  { timeout: 40000 },
  async () => {
    const config = {
      workspace: "three-acts",
      site: "lumacast",
      siteUrl: "https://lumacast-tawny.vercel.app",
    };
    const marker = crypto.randomUUID();
    const collections = Object.fromEntries(
      keys.map((key) => [
        "custom-" + key,
        initial[key].map((row, i) => ({
          id: String(i),
          publishStatus: "draft",
          createdAt: "2026-12-21",
          modifiedAt: "2026-12-21",
          values: row.slug === "canvas" ? { ...row, title: marker } : row,
        })),
      ]),
    );
    const target = {
      collectionId: "custom-guides",
      recordId: String(guides.findIndex((g) => g.slug === "canvas")),
    };
    const input = { collections, target, features: [] };
    await withDraftBuild(input, config, undefined, async (dir: string) => {
      const index = await previewIndex(dir, config, input);
      assert.equal(index?.path, "/docs/canvas");
      assert.ok(
        index?.pageRecords.some(
          (r: { recordId: string; path: string }) => r.path === index.path && r.recordId === target.recordId,
        ),
      );
      const landing = await readFile(join(dir, "docs/index.html"), "utf8");
      assert.match(landing, /<h1[^>]*>Install LumaCast<\/h1>/, "the docs open on the first guide");
      for (const path of ["docs/canvas/index.html", "search.json"]) {
        const text = await readFile(join(dir, path), "utf8");
        assert.ok(text.includes(marker));
        if (path.endsWith(".html")) assert.ok(text.includes("noindex,nofollow"));
        const publicText = await readFile(join("dist", path), "utf8").catch(() => "");
        assert.equal(publicText.includes(marker), false);
      }
    });
  },
);

test("every installer on the download page counts as a download, and other links don't", () => {
  const base = "https://github.com/IT-PSAPE/LumaCast/releases/";
  const found = prepare(initial).downloads.flatMap(({ slug, version, file, alternate }) =>
    [file, alternate].filter(Boolean).map((name) => ({ slug, version, ...installerDownload(`${base}download/cast-v${version}/${name}`) })));
  assert.equal(found.length, 5);
  for (const { slug, version, installer_system, installer_version, app_name } of found)
    assert.deepEqual([installer_system, installer_version, app_name], [slug, version, "cast"]);
  for (const href of [base, `${base}tag/cast-v0.6.6`, "https://example.com/releases/download/cast-v0.6.6/LumaCast.exe"]) assert.equal(installerDownload(href), null);
});
