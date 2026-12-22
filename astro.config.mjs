// @ts-check
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { resolvePublishedImages } from "./src/content/published-images";
import { buildProfile, startPublicationCheck } from "./src/content/publication";
import { readStaging, stagingModule, writeStagingMarker } from "./src/content/staging";
import { writePageRoutes } from "./src/content/page-routes";
import { buildRedirects, verifyArticleRedirects } from "./src/content/article-redirects";
import { getOptionalRoutes, runtimeApiPattern } from "./src/site-capabilities";
import { loadBuildSiteProfile } from "./src/content/site-profile";
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

const env = loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), "");
const apiOrigin = env.API_ORIGIN;
const { production, site } = buildProfile(env);
if (env.PUBLIC_SITE?.trim() && !env.PUBLIC_WORKSPACE?.trim()) {
  throw new Error("Set PUBLIC_WORKSPACE when configuring PUBLIC_SITE.");
}

const staging = env.CONTENT_SOURCE === "staging" ? await readStaging(env) : undefined;
const draftPreview = env.CONTENT_SOURCE === "draft";
const readOnly = draftPreview || (Boolean(staging) && env.STAGING_INTERACTIONS !== "1");
const verify = env.CONTENT_SOURCE === "api" && (production || process.env.VERCEL_ENV === "preview" || env.PUBLISH_VERIFY === "1");
const capabilities = await loadBuildSiteProfile(env, production);
const finishPublication = verify ? await startPublicationCheck(
  { ...env, JOURNAL_SOURCE_SITE: capabilities.journalSource }, capabilities.features, production ? site : undefined
) : undefined;
const proxyPattern = runtimeApiPattern(capabilities);

if (production && proxyPattern && !apiOrigin && !env.PUBLIC_API_URL) {
  throw new Error("Set API_ORIGIN or PUBLIC_API_URL for enabled runtime capabilities.");
}

const mediaOrigin = env.PUBLIC_MEDIA_ORIGIN;
if ((env.CONTENT_SOURCE === "api" || staging) && !mediaOrigin) {
  throw new Error("Set PUBLIC_MEDIA_ORIGIN to the Cloudflare delivery origin for the client site.");
}
if (mediaOrigin) {
  const url = new URL(mediaOrigin);
  if (url.protocol !== "https:" || url.origin !== mediaOrigin || url.origin === new URL(site).origin) {
    throw new Error("PUBLIC_MEDIA_ORIGIN must be a separate HTTPS origin with no path or trailing slash.");
  }
}

const { redirects, moves } = await buildRedirects(env, capabilities, site, staging);

// https://astro.build/config
export default defineConfig({
  // Canonical origin, baked into canonicals, sitemap, robots.txt, and llms.txt
  // (exposed to code as `import.meta.env.SITE`).
  site,
  output: "static",
  // Keep the platform fixture routes separate from the LumaCast editorial site.
  srcDir: env.PUBLIC_WORKSPACE === "three-acts" && env.PUBLIC_SITE === "lumacast" ? "./src/luma" : "./src",
  ...(env.CONTENT_SOURCE === "draft" ? { cacheDir: "./.draft-cache", build: { inlineStylesheets: "always" } } : {}),
  redirects,
  integrations: [
    react(),
    {
      name: "three-acts-site-routes",
      hooks: {
        "astro:build:done": async ({ dir, pages }) => {
          await verifyArticleRedirects(dir, moves);
          await resolvePublishedImages(dir, env, staging);
          await finishPublication?.(dir);
          if (staging) await writeStagingMarker(dir, staging);
          if (!staging) await writePageRoutes(dir, pages, env, site);
        },
        "astro:config:setup": ({ injectRoute }) => {
          for (const [pattern, file] of getOptionalRoutes(capabilities, env)) {
            injectRoute({ pattern, entrypoint: new URL(`./src/feature-pages/${file}`, import.meta.url) });
          }
        }
      }
    }
  ],
  vite: {
    plugins: [tailwindcss(), stagingModule(staging)],
    define: {
      __THREE_ACTS_SITE_CAPABILITIES__: JSON.stringify(capabilities.features),
      "import.meta.env.JOURNAL_SOURCE_SITE": JSON.stringify(capabilities.journalSource ?? ""),
      "import.meta.env.SITE_AUTH": JSON.stringify(capabilities.auth),
      "import.meta.env.SITE_COMMERCE": JSON.stringify(capabilities.commerce),
      "import.meta.env.SITE_FORMS": JSON.stringify(capabilities.forms),
      "import.meta.env.SITE_ORDER_HISTORY": JSON.stringify(capabilities.orderHistory),
      "import.meta.env.SITE_STAGING": JSON.stringify(Boolean(staging)),
      "import.meta.env.SITE_DRAFT": JSON.stringify(draftPreview),
      "import.meta.env.SITE_READ_ONLY": JSON.stringify(readOnly),
      "import.meta.env.SITE_ANALYTICS": JSON.stringify(!staging && capabilities.analytics)
    },
    // Same-origin `/api/*` in dev, proxied to the API app (Vercel rewrite in prod).
    server: apiOrigin && !readOnly
      ? {
          proxy: {
            "^/api/site/features$": { target: apiOrigin, changeOrigin: true },
            ...(proxyPattern ? { [`^/api/(${proxyPattern})(?:/|$)`]: {
              target: apiOrigin,
              changeOrigin: true
            } } : {})
          }
        }
      : undefined,
    ssr: {
      // Bundle Base UI during static rendering.
      noExternal: ["@base-ui-components/react"]
    }
  }
});
