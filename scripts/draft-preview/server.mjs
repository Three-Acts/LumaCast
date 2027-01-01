import { constants } from "node:buffer";
import { timingSafeEqual } from "node:crypto";
import { readFile, realpath } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { navigationRenderer, render, sweepRenders, website } from "./render.mjs";

const mediaTypes = new Map(Object.entries({
  ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".avif": "image/avif", ".gif": "image/gif", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".woff": "font/woff"
}));

export function settings(env) {
  const secret = env.DRAFT_PREVIEW_SECRET;
  const workspace = env.PUBLIC_WORKSPACE;
  const site = env.PUBLIC_SITE || "main";
  if (!secret || !/^[!-~]{32,512}$/.test(secret)) throw new Error("Set a unique DRAFT_PREVIEW_SECRET of at least 32 characters.");
  if (!workspace || ![workspace, site].every((key) => /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(key))) {
    throw new Error("Set PUBLIC_WORKSPACE and PUBLIC_SITE for this renderer.");
  }
  const mediaOrigin = env.PUBLIC_MEDIA_ORIGIN || undefined;
  if (mediaOrigin && (!mediaOrigin.startsWith("https://") || new URL(mediaOrigin).origin !== mediaOrigin)) {
    throw new Error("Use a separate HTTPS origin for PUBLIC_MEDIA_ORIGIN.");
  }
  // An operator may set a smaller memory budget for this dedicated renderer.
  const maxBytes = Number(env.DRAFT_PREVIEW_MAX_BYTES ?? constants.MAX_STRING_LENGTH);
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > constants.MAX_STRING_LENGTH) {
    throw new Error("Set DRAFT_PREVIEW_MAX_BYTES to a positive byte count within the runtime limit.");
  }
  return { secret, workspace, site, mediaOrigin, siteUrl: env.VITE_SITE_URL, maxBytes };
}

// The editor receives private HTML in a POST response. Only ordinary public
// images and fonts can be fetched by a browser, never the build directory.
async function getAsset(url, response) {
  const path = new URL(url, "http://preview.local").pathname;
  const mime = mediaTypes.get(extname(path).toLowerCase());
  const root = join(website, "public");
  if (mime && /^\/(?:[\w-]+\/)*[\w-][\w.-]*$/.test(path)) {
    const file = await realpath(join(root, path)).catch(() => "");
    if (file.startsWith(root + sep)) {
      const data = await readFile(file);
      response.writeHead(200, {
        "Content-Type": mime, "Access-Control-Allow-Origin": "*",
        "Content-Security-Policy": "default-src 'none'; sandbox"
      });
      return response.end(data);
    }
  }
  response.writeHead(404).end();
}

export function previewServer(config, build = config.cacheNavigation ? navigationRenderer() : render) {
  const credential = Buffer.from("Bearer " + config.secret);
  let busy = false;
  return createServer({ requestTimeout: 10000, headersTimeout: 5000 }, async (request, response) => {
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-Robots-Tag", "noindex, nofollow");
    response.setHeader("X-Content-Type-Options", "nosniff");
    const finish = (status, result = {}) => response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(result));
    if (request.method === "GET") return getAsset(request.url, response).catch(() => finish(404));
    if (request.method !== "POST" || request.url !== "/render") return finish(404);
    const auth = Buffer.from(request.headers.authorization ?? "");
    if (auth.length !== credential.length || !timingSafeEqual(auth, credential)) return finish(401);
    if (request.headers["content-type"]?.split(";")[0] !== "application/json") return finish(415);
    if (busy) return finish(429);
    busy = true;
    const controller = new AbortController();
    response.on("close", () => controller.abort());
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > config.maxBytes) return finish(413);
        chunks.push(chunk);
      }
      let data;
      try {
        data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      } catch {
        return finish(400);
      }
      if (data?.workspace !== config.workspace || data.site !== config.site) return finish(403);
      if (!data.collections || typeof data.collections !== "object" || Array.isArray(data.collections) ||
          !Array.isArray(data.features) || !data.features.every((feature) => typeof feature === "string" && /^[a-z-]+$/.test(feature))) return finish(400);
      const result = await build(data, config, controller.signal);
      if (!result) return finish(404);
      return finish(200, result);
    } catch {
      // Astro diagnostic output may include draft text. Never return or log it.
      if (!response.destroyed) finish(500);
    } finally {
      busy = false;
    }
  });
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const host = process.env.DRAFT_PREVIEW_HOST || "127.0.0.1";
  const port = Number(process.env.DRAFT_PREVIEW_PORT || process.env.PORT || 4322);
  const config = settings(process.env);
  if (!config.mediaOrigin) console.warn("PUBLIC_MEDIA_ORIGIN is missing. Draft previews will omit CMS images.");
  await sweepRenders().catch(() => console.warn("Could not clear earlier preview files from the temporary directory."));
  previewServer(config).listen(port, host, () => console.log(`Draft renderer listening on ${host}:${port}`));
}
