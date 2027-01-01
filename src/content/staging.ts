import { writeFile } from "node:fs/promises";
import { createApiClient } from "@three-acts/sdk";
import type { CmsRecord } from "@three-acts/sdk/cms";
import type { RedirectRule } from "@three-acts/sdk/content";
import type { Plugin } from "vite";
import type { ContentEnvironment } from "./source";
import { patientFetch } from "./patient-fetch";

export type StagingSnapshot = {
  site: string;
  revision: string;
  media?: Record<string, string>;
  collections: Record<string, CmsRecord[]>;
  redirects: RedirectRule[];
  /** The live site's address, for canonical links. Older APIs omit it. */
  productionUrl?: string | null;
  /** Built to preview one record. Never indexed. */
  preview?: boolean;
};

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const key = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function validSnapshot(value: StagingSnapshot, identity: string) {
  return value?.site === identity && typeof value.revision === "string" && uuid.test(value.revision)
    && Array.isArray(value.redirects) && value.redirects.every((rule) =>
      typeof rule?.sourcePath === "string" && typeof rule.targetUrl === "string" && [301, 302, 307, 308].includes(rule.statusCode))
    && value.collections && typeof value.collections === "object" && !Array.isArray(value.collections)
    && Object.values(value.collections).every((rows) => Array.isArray(rows) && rows.every((row) =>
      row?.publishStatus === "published" && !Object.hasOwn(row, "liveValues")));
}

/** Runs only in astro.config. The credential never enters a page module or client bundle. */
export async function readStaging(env: ContentEnvironment & { STAGING_CONTENT_SECRET?: string; SOURCE_STAGING_REVISION?: string; VERCEL_DEPLOYMENT_ID?: string }): Promise<StagingSnapshot> {
  const workspace = env.PUBLIC_WORKSPACE?.trim();
  const site = env.PUBLIC_SITE?.trim() || "main";
  const secret = env.STAGING_CONTENT_SECRET;
  if (!workspace || !key.test(workspace) || !key.test(site)) throw new Error("Set PUBLIC_WORKSPACE and a valid site for staging.");
  if (!secret || !/^[!-~]{32,512}$/.test(secret)) throw new Error("Set a site-specific STAGING_CONTENT_SECRET of at least 32 characters.");
  const origin = env.API_ORIGIN?.replace(/\/+$/, "");
  // The SDK rejects non-HTTPS origins (except loopback) and refuses redirects.
  if (!origin || URL.parse(origin)?.origin !== origin) throw new Error("Set API_ORIGIN to the trusted API origin without a path.");
  const { apiFetch } = createApiClient({ baseUrl: origin + "/api", workspace, site, fetch: patientFetch() });
  const snapshot = await apiFetch<StagingSnapshot>("/site/staging", {
    credentials: "omit", cache: "no-store", headers: {
      "x-staging-secret": secret,
      ...(env.VERCEL_DEPLOYMENT_ID && { "x-staging-deployment": env.VERCEL_DEPLOYMENT_ID })
    }
  });
  if (!validSnapshot(snapshot, workspace + "/" + site)) throw new Error("Invalid staging snapshot for this website.");
  if (env.SOURCE_STAGING_REVISION && snapshot.revision !== env.SOURCE_STAGING_REVISION) {
    throw new Error("The staging revision changed. Review the latest deployment in Source.");
  }
  return snapshot;
}

/** Supply one immutable revision to both Astro routing and prerendering, without writing a private cache. */
export function stagingModule(snapshot?: StagingSnapshot): Plugin {
  const name = "virtual:three-acts-staging";
  return {
    name: "three-acts-staging",
    resolveId(id) {
      if (id === name) return "\0" + name;
    },
    load(id, options) {
      if (id !== "\0" + name) return;
      if (!snapshot) return "export default undefined;";
      if (!options?.ssr) throw new Error("Staged content can only be imported while rendering on the server.");
      return "export default JSON.parse(" + JSON.stringify(JSON.stringify(snapshot)) + ");";
    }
  };
}

export async function writeStagingMarker(output: URL, { site, revision }: StagingSnapshot) {
  await writeFile(new URL("three-acts-staging.json", output), JSON.stringify({ site, revision }) + "\n", "utf8");
}
