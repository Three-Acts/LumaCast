// @ts-check
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";
import { resolvePublishedImages } from "./src/content/published-images";
import { buildProfile, startPublicationCheck } from "./src/content/publication";
import { productionOrigin } from "./src/content/indexing";
import { readStaging, stagingModule, writeStagingMarker } from "./src/content/staging";
import { previewProxy, readableUrl, siteRedirects, writeRedirectOutput } from "./src/content/redirects";
import { offlinePaths, removeOfflinePages, writePageRoutes } from "./src/content/page-routes";
import { textIn, translatedText } from "./src/content/text";
import { buildLanguages, formerFaqPages, inEveryLanguage, siteLanguages } from "./src/content/languages";
import { localPath } from "./src/lib/locale";
import { buildRedirects, verifyArticleRedirects } from "./src/content/article-redirects";
import { showsDemoBookings } from "./src/bookings";
import { getOptionalRoutes, runtimeApiPattern } from "./src/site-capabilities";
import { loadBuildSiteProfile } from "./src/content/site-profile";
import { assertPrivateSecrets, paymentGuard } from "./src/payment-guard";
import payments from "./src/payments";
import { defineConfig } from "astro/config";
import { loadEnv } from "vite";

const env = loadEnv(process.env.NODE_ENV ?? "production", process.cwd(), "");
assertPrivateSecrets(env, payments);
const apiOrigin = env.API_ORIGIN;
const { production, site } = buildProfile(env);
if (env.PUBLIC_SITE?.trim() && !env.PUBLIC_WORKSPACE?.trim()) {
  throw new Error("Set PUBLIC_WORKSPACE when configuring PUBLIC_SITE.");
}

const staging = env.CONTENT_SOURCE === "staging" ? await readStaging(env) : undefined;
const draftPreview = env.CONTENT_SOURCE === "draft";
const readOnly = draftPreview || (Boolean(staging) && env.STAGING_INTERACTIONS !== "1");
// Every language is a build of its own. The default one starts the others and finishes the release.
const language = env.SITE_LANGUAGE ?? "";
const verify = !language && env.CONTENT_SOURCE === "api" && (production || process.env.VERCEL_ENV === "preview" || env.PUBLISH_VERIFY === "1");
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

const { redirects, moves, rules } = await buildRedirects(env, capabilities, site, staging);
const { languages, languageRules } = language || draftPreview ? { languages: [], languageRules: {} } : await siteLanguages(env, staging);
const offline = language || draftPreview ? new Set() : await offlinePaths(env, staging);

// https://astro.build/config
export default defineConfig({
  // Canonical origin, baked into canonicals, sitemap, robots.txt, and llms.txt
  // (exposed to code as `import.meta.env.SITE`).
  site,
  output: "static",
  // Pages choose what to fetch early. Nothing is fetched by default.
  prefetch: { prefetchAll: false },
  // Keep the platform fixture routes separate from the LumaCast editorial site.
  srcDir: env.PUBLIC_WORKSPACE === "three-acts" && env.PUBLIC_SITE === "lumacast" ? "./src/luma" : "./src",
  // Files in public/ have one address for every language.
  ...(language && !draftPreview ? { publicDir: "./.no-public" } : {}),
  ...(env.CONTENT_SOURCE === "draft" ? { cacheDir: "./.draft-cache", build: { inlineStylesheets: "always" } } : {}),
  integrations: [
    react(),
    {
      name: "three-acts-site-routes",
      hooks: {
        "astro:build:done": async ({ dir, pages }) => {
          if (language && !draftPreview) return;
          await verifyArticleRedirects(dir, moves);
          await buildLanguages(dir, languages, staging);
          if (!staging) await writePageRoutes(dir, pages, env, site, offline);
          await removeOfflinePages(dir, offline, languages);
          const currentRules = await resolvePublishedImages(dir, env, staging, [...inEveryLanguage(rules, languages, site), ...formerFaqPages(languages)]);
          await finishPublication?.(dir);
          if (staging) await writeStagingMarker(dir, staging);
          if (!draftPreview) await writeRedirectOutput(dir, currentRules, site, capabilities, {
            moves: inEveryLanguage(moves, languages, site), languages, countries: Object.values(languageRules).flatMap(({ countries }) => countries)
          });
        },
        "astro:config:setup": async ({ config, command, injectRoute, updateConfig }) => {
          // Article moves retain verified HTML fallbacks on static hosts.
          updateConfig({ redirects: command === "dev" ? Object.fromEntries(
            // Astro's own server can't match a query, brackets or a percent sign, and encodes the destination itself. The built routes handle them.
            [...siteRedirects(rules, site, capabilities)].flatMap(([source, rule]) => /[?[\]%]/.test(source) ? [] : [[source, { ...rule, destination: readableUrl(rule.destination) }]])
          ) : Object.fromEntries(
            Object.entries(redirects).map(([source, rule]) => [source, { ...rule, destination: localPath(rule.destination, language) }])
          ) });
          if (command === "preview") updateConfig({ vite: { preview: { proxy: await previewProxy(config.outDir) } } });
          for (const [pattern, file] of getOptionalRoutes(capabilities, env)) {
            injectRoute({ pattern, entrypoint: new URL(`./src/feature-pages/${file}`, import.meta.url) });
          }
        }
      }
    }
  ],
  vite: {
    plugins: [textIn(language), tailwindcss(), stagingModule(staging), paymentGuard()],
    define: {
      __THREE_ACTS_SITE_CAPABILITIES__: JSON.stringify(capabilities.features),
      "import.meta.env.JOURNAL_SOURCE_SITE": JSON.stringify(capabilities.journalSource ?? ""),
      "import.meta.env.SITE_LANGUAGE": JSON.stringify(language),
      "import.meta.env.SITE_LANGUAGES": JSON.stringify(env.SITE_LANGUAGES ?? ""),
      "import.meta.env.TRANSLATED_TEXT": JSON.stringify(translatedText(languages.length ? languages : (env.SITE_LANGUAGES || language).split(" "))),
      "import.meta.env.SITE_AUTH": JSON.stringify(capabilities.auth),
      "import.meta.env.SITE_COMMERCE": JSON.stringify(capabilities.commerce),
      "import.meta.env.SITE_FORMS": JSON.stringify(capabilities.forms),
      "import.meta.env.SITE_DEMO_BOOKINGS": JSON.stringify(capabilities.forms && showsDemoBookings(env)),
      "import.meta.env.SITE_ORDER_HISTORY": JSON.stringify(capabilities.orderHistory),
      "import.meta.env.SITE_STAGING": JSON.stringify(Boolean(staging)),
      "import.meta.env.SITE_PREVIEW": JSON.stringify(Boolean(staging?.preview)),
      "import.meta.env.SITE_CANONICAL_ORIGIN": JSON.stringify(productionOrigin(staging?.productionUrl) ?? ""),
      "import.meta.env.SITE_DRAFT": JSON.stringify(draftPreview),
      "import.meta.env.SITE_READ_ONLY": JSON.stringify(readOnly),
      "import.meta.env.SITE_ANALYTICS": JSON.stringify(!staging && capabilities.analytics)
    },
    // Same-origin `/api/*` in dev, proxied to the API app (Vercel rewrite in prod).
    server: apiOrigin && !readOnly
      ? {
          proxy: {
            "^/api/site/features$": { target: apiOrigin, changeOrigin: true },
            "^/api/site/live/[a-z][a-z0-9-]*$": { target: apiOrigin, changeOrigin: true },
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
