import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { createApiClient } from "@three-acts/sdk";
import type { ContentEnvironment } from "./source";
import { patientFetch } from "./patient-fetch";

type Publication = { site: string; revision: string; featureDigest: string; canonicalOrigin?: string; sharedContent?: { sourceSite: string; revision: string; journal?: true } };
const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;

/** A generic release must explicitly identify its content and website before any API read. */
export function buildProfile(env: Record<string, string | undefined>) {
  const release = env.THREE_ACTS_RELEASE === "1";
  if (env.THREE_ACTS_RELEASE && !release && env.THREE_ACTS_RELEASE !== "0") throw new Error("Use THREE_ACTS_RELEASE=1 for a production release.");
  const vercel = env.VERCEL_ENV === "production";
  const production = release || vercel;
  if (release && env.CONTENT_SOURCE !== "api") throw new Error("Set CONTENT_SOURCE=api for a release.");
  if (release && (!env.PUBLIC_WORKSPACE?.trim() || !env.PUBLIC_SITE?.trim())) throw new Error("Set PUBLIC_WORKSPACE and PUBLIC_SITE for a release.");
  if (production && !env.CONTENT_SOURCE) throw new Error("Set CONTENT_SOURCE=api for a production site or explicitly choose mock for a demo.");
  const site = env.VITE_SITE_URL?.replace(/\/+$/, "") ||
    (vercel && env.VERCEL_PROJECT_PRODUCTION_URL ? "https://" + env.VERCEL_PROJECT_PRODUCTION_URL : undefined);
  if (production && (!site || !URL.canParse(site) || new URL(site).origin !== site || !site.startsWith("https://"))) {
    throw new Error("Set VITE_SITE_URL to the public HTTPS origin without a path.");
  }
  return { production, site: site ?? "https://example.com" };
}

/** Capture the site's publication before the first content read. No publisher credentials enter the build. */
export async function startPublicationCheck(env: ContentEnvironment, features: readonly string[], productionOrigin?: string) {
  // Use the profile actually passed to Astro's route injector and Vite defines.
  const featureDigest = createHash("sha256").update(JSON.stringify([...features].sort())).digest("hex");
  const workspace = env.PUBLIC_WORKSPACE?.trim();
  const site = env.PUBLIC_SITE?.trim() || "main";
  const origin = (env.CONTENT_API_ORIGIN || env.API_ORIGIN)?.replace(/\/+$/, "");
  if (!workspace || !origin) throw new Error("Set the workspace and content API origin to verify publication.");
  const { apiFetch } = createApiClient({ baseUrl: origin + "/api", workspace, site, fetch: patientFetch() });
  async function read() {
    const marker = await apiFetch<Publication>("/site/revision", { cache: "no-store" });
    if (marker?.site !== `${workspace}/${site}` || typeof marker.revision !== "string" || !uuid.test(marker.revision)) {
      throw new Error("The API did not return this website’s publication revision.");
    }
    if (marker.featureDigest !== featureDigest) {
      throw new Error("Published features differ from this build’s website profile. Rebuild with the current capabilities.");
    }
    if (productionOrigin && !marker.canonicalOrigin) {
      throw new Error("Configure PUBLISH_VERIFY_ORIGIN on the API for this site before releasing.");
    }
    if (productionOrigin && marker.canonicalOrigin !== productionOrigin) {
      throw new Error(`This site expects ${marker.canonicalOrigin} but the build uses ${productionOrigin}. Correct VITE_SITE_URL before releasing.`);
    }
    const { sharedContent } = marker;
    if (sharedContent !== undefined &&
        (!sharedContent || typeof sharedContent.sourceSite !== "string" || !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sharedContent.sourceSite) ||
         typeof sharedContent.revision !== "string" || !uuid.test(sharedContent.revision))) {
      throw new Error("The API returned an invalid shared publication revision.");
    }
    if ((sharedContent?.journal !== undefined && sharedContent.journal !== true) ||
        (sharedContent?.journal ? sharedContent.sourceSite : undefined) !== env.JOURNAL_SOURCE_SITE) {
      throw new Error("The shared journal changed. Rebuild with the current website profile.");
    }
    return JSON.stringify({
      site: marker.site, revision: marker.revision, featureDigest,
      ...(productionOrigin ? { canonicalOrigin: productionOrigin } : {}),
      ...(sharedContent ? { sharedContent: {
        sourceSite: sharedContent.sourceSite, revision: sharedContent.revision, journal: sharedContent.journal
      } } : {})
    });
  }
  const before = await read();
  return async (output: URL) => {
    if (await read() !== before) throw new Error("Published content changed while the website was building. Rebuild to use one revision.");
    // Identify what the compiled homepage actually rendered. A revision alone
    // cannot distinguish the original launch copy from published CMS rows.
    let marker = before;
    if (env.PUBLIC_WORKSPACE === "three-acts" && env.PUBLIC_SITE === "lumacast") {
      const html = await readFile(new URL("index.html", output), "utf8");
      if (/<html[^>]* data-three-acts-content="launch"/.test(html)) {
        marker = JSON.stringify({ ...JSON.parse(before), homepageSource: "launch" });
      }
    }
    await writeFile(new URL("three-acts-publication.json", output), marker + "\n", "utf8");
  };
}
