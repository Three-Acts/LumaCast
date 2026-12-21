import { routes, type VercelConfig } from "@vercel/config/v1";

const apiOrigin = process.env.API_ORIGIN?.replace(/\/+$/, "");

const readOnly = process.env.CONTENT_SOURCE === "staging" && process.env.STAGING_INTERACTIONS !== "1";

export const config: VercelConfig = {
  framework: "astro",
  installCommand: "node scripts/install-platform.mjs && npm ci",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  cleanUrls: true,
  // Vercel evaluates rewrites separately from Astro's build. The shared API
  // enforces the live site capability and authorizes each forwarded request.
  rewrites: apiOrigin && !readOnly
    ? [routes.rewrite("/api/site/features", `${apiOrigin}/api/site/features`), routes.rewrite("/api/(auth|forms|shop)/(.*)", `${apiOrigin}/api/$1/$2`)]
    : []
};
