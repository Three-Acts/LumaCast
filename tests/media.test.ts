import assert from "node:assert/strict";
import { test } from "node:test";
import { createPublishedContent } from "@three-acts/sdk/content";
import { mediaUrl, projectMediaUrl } from "../src/lib/media";

test("website media uses the configured Cloudflare delivery origin", () => {
  const origin = "https://media.example.com";
  const asset = `${origin}/client/gallery/cover.webp?version=3`;
  assert.equal(mediaUrl(asset, origin, "client"), asset);

  for (const input of [
    "/cover.webp",
    "//media.example.com/cover.webp",
    "https://website.example.com/cover.webp",
    "https://media.example.com.example.net/cover.webp",
    "http://media.example.com/cover.webp",
    "https://user@media.example.com/cover.webp",
    "data:image/png;base64,AA==",
    `${origin}/other-client/cover.webp`,
    `${origin}/client/%2e%2e/other-client/cover.webp`,
    `${origin}/client/..%2Fother-client/cover.webp`
  ]) {
    assert.equal(mediaUrl(input, origin, "client"), undefined, input);
  }

  assert.equal(mediaUrl(asset, "", "client"), undefined);
  assert.equal(mediaUrl(asset, origin, ""), undefined);
});

test("named sites accept their own media and main rejects child site namespaces", () => {
  const origin = "https://media.example.com";
  const asset = `${origin}/client/sites/shop/blog/guide%20cover.webp`;

  assert.equal(mediaUrl(asset, origin, "client", "shop"), asset);
  assert.equal(mediaUrl(asset, origin, "client", "main"), undefined);
  assert.equal(mediaUrl(asset.replace("/sites/", "/%73ites/"), origin, "client", "main"), undefined);
  assert.equal(mediaUrl(asset, origin, "client", "shop-two"), undefined);
  assert.equal(mediaUrl(`${origin}/client/sites/shop-2/cover.webp`, origin, "client", "shop"), undefined);
});

test("portal images require a matching published project record, media origin and source namespace", async () => {
  const origin = "https://media.example.com";
  const asset = `${origin}/client/sites/shop/blog/guide%20cover.webp`;
  const sibling = `${origin}/client/sites/admin/private.webp`;
  const other = "https://untrusted.example.com/client/sites/shop/blog/guide.webp";
  const content = createPublishedContent({
    origin: "https://api.example.com", workspace: "client", site: "portal",
    fetch: async () => Response.json({ ok: true, data: {
      sourceSite: "shop", mediaFields: ["coverImage", "gallery"], total: 1,
      records: [{
        id: "example", createdAt: "2026-12-10", modifiedAt: "2026-12-11", publishStatus: "published",
        values: { coverImage: JSON.stringify({ src: asset }), gallery: JSON.stringify([{ src: sibling }, { src: other }]) }
      }]
    } })
  });
  const [record] = await content.listProjectRecords("articles");
  assert.equal(projectMediaUrl(record, asset, origin, "client", "portal"), asset);
  assert.equal(projectMediaUrl(record, asset, origin, "other", "portal"), undefined);
  assert.equal(projectMediaUrl(record, asset, origin, "client", "another-site"), undefined);
  assert.equal(projectMediaUrl(record, other, origin, "client", "portal"), undefined);
  assert.equal(projectMediaUrl(record, sibling, origin, "client", "portal"), undefined);
  assert.equal(projectMediaUrl(record, `${origin}/client/sites/shop/elsewhere.webp`, origin, "client", "portal"), undefined);
  assert.equal(projectMediaUrl({ ...record }, asset, origin, "client", "portal"), undefined);
  assert.equal(mediaUrl(asset, origin, "client", "portal"), undefined);
});
