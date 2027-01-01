import { routes, type VercelConfig } from "@vercel/config/v1";
import { files, mediaUrl } from "./src/luma/media-url.ts";

const mediaOrigin = process.env.PUBLIC_MEDIA_ORIGIN;
const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");

const readOnly = process.env.CONTENT_SOURCE === "staging" && process.env.STAGING_INTERACTIONS !== "1";

export const config: VercelConfig = {
  framework: "astro",
  installCommand: "node scripts/install-platform.mjs && npm ci",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  // The build emits clean URL aliases after explicit CMS redirects.
  // Preserve links shared before the Cloudflare migration, including cached
  // pages and social images. New HTML points directly to the media origin.
  redirects: mediaOrigin
    ? Object.keys(files).map(file => ({
        source: "/media/" + file,
        destination: mediaUrl(file, mediaOrigin),
        permanent: false
      }))
    : [],
  // Vercel evaluates rewrites separately from Astro's build. The shared API
  // enforces the live site capability and authorizes each forwarded request.
  // Framing is left open on purpose so previews and embeds keep working.
  headers: [{
    source: "/(.*)",
    headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
    ]
  }],
  rewrites: apiOrigin && !readOnly
    ? [
        routes.rewrite("/api/site/features", `${apiOrigin}/api/site/features`),
        routes.rewrite("/api/site/live/:key", `${apiOrigin}/api/site/live/:key`),
        routes.rewrite("/api/(auth|forms|shop)/(.*)", `${apiOrigin}/api/$1/$2`)
      ]
    : []
};
