import { createServer } from "node:http";
import { extname, join } from "node:path";
import { readdir, readFile } from "node:fs/promises";
import { withDraftBuild } from "./render.mjs";
import schema from "../../src/luma/schema.json" with { type: "json" };

const config = {
  workspace: "three-acts",
  site: "lumacast",
  mediaOrigin: "https://lumacast-assets.threeacts.dev",
  siteUrl: "http://127.0.0.1:4328",
};
const types = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css",
  ".js": "text/javascript",
  ".json": "application/json",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

async function snapshot(token) {
  const collections = {};
  for (const id of [...schema.map((c) => c.id), "page-settings", "site-settings"]) {
    const records = [];
    for (;;) {
      const res = await fetch(
        "https://api.threeacts.dev/api/cms/collections/" + id + "/records?limit=500&offset=" + records.length,
        {
          headers: {
            "X-Workspace": config.workspace,
            "X-Site": config.site,
            Authorization: "Bearer " + token,
          },
          redirect: "error",
          signal: AbortSignal.timeout(30000),
        },
      );
      if (!res.ok) throw Error("Source " + id + " returned HTTP " + res.status);
      const { data } = await res.json();
      records.push(...data.records);
      if (records.length === data.total) break;
      if (!data.records.length || records.length >= 3000) throw Error("Incomplete Source snapshot.");
    }
    collections[id] = records.filter((row) => row.publishStatus !== "not_published");
  }
  return collections;
}

async function filesInMemory(dir) {
  const files = new Map();
  for (const name of await readdir(dir, { recursive: true })) {
    const mime = types[extname(name)];
    if (!mime || !/^([\w-]+[/\\])*[\w.-]+$/.test(name)) continue;
    const path = "/" + name.replaceAll("\\", "/");
    const file = { mime, body: await readFile(join(dir, name)) };
    files.set(path, file);
    if (path.endsWith("/index.html")) {
      files.set(path.slice(0, -10), file);
      files.set(path.slice(0, -11), file);
    }
  }
  return files;
}

async function start() {
  if (process.env.VERCEL || !process.env.SOURCE_SESSION_TOKEN) throw Error("Use a local Source session.");
  const token = process.env.SOURCE_SESSION_TOKEN;
  delete process.env.SOURCE_SESSION_TOKEN;
  const collections = await snapshot(token);
  const files = await withDraftBuild({ collections, features: [] }, config, undefined, filesInMemory);
  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Robots-Tag", "noindex, nofollow");
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Content-Security-Policy", "frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    if (
      req.headers.host !== new URL(config.siteUrl).host ||
      !["HEAD", "GET"].includes(req.method) ||
      (req.headers.origin && req.headers.origin !== config.siteUrl) ||
      !["none", "same-origin", undefined].includes(req.headers["sec-fetch-site"])
    ) {
      res.writeHead(403).end();
      return;
    }
    const file = files.get(req.url.split("?")[0]);
    if (!file) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": file.mime }).end(req.method === "HEAD" ? undefined : file.body);
  });
  server.listen(4328, "127.0.0.1", () => console.log("Private Source snapshot ready at " + config.siteUrl));
}
start().catch((error) => {
  console.error(
    error.message.startsWith("Source custom-")
      ? error.message
      : "Private preview failed. Check your Source session and draft fields.",
  );
  process.exitCode = 1;
});
