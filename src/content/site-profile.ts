import { ApiRequestError, createApiClient, siteApiPaths, type SiteFeaturesResponse } from "@three-acts/sdk";
import { configureSiteCapabilities, declaredSiteCapabilities, defaultDemoCapabilities } from "../site-capabilities";
import type { ContentEnvironment } from "./source";
import { patientFetch } from "./patient-fetch";

type ProfileEnvironment = ContentEnvironment & {
  PUBLIC_API_URL?: string;
  SITE_FEATURES?: string;
  SITE_PRESET?: string;
};

/** What a developer needs from a failed request, without the advice written for visitors. */
function reason(cause: unknown): string {
  const causes: string[] = [];
  for (let error = cause; error instanceof Error; error = error.cause) {
    if (error instanceof ApiRequestError && error.kind === "api") causes.push(`HTTP ${error.status}: ${error.message}`);
    else if (!(error instanceof ApiRequestError && error.cause)) causes.push(error.message || (error as NodeJS.ErrnoException).code || error.name);
  }
  return causes.join(": ");
}

/**
 * The address and what went wrong with it, unless the address could hold a
 * secret. No pattern can cut every password out of a malformed address, so
 * one with any sign of a user, query or fragment is not repeated at all, and
 * neither is an error that might quote it.
 */
function unreachable(baseUrl: string, cause: unknown): string {
  return /[@?#\\\s]|%40/.test(baseUrl)
    ? "the platform API. Use an address with no user name, password, query or #fragment"
    : `the platform API at ${baseUrl} (${reason(cause)})`;
}

/** Resolves the profile once on the Astro server, leaving built HTML independent of the API. */
export async function loadBuildSiteProfile(env: ProfileEnvironment, production = false): Promise<typeof defaultDemoCapabilities & { journalSource?: string }> {
  const declared = declaredSiteCapabilities(env);
  const configuredWorkspace = env.PUBLIC_WORKSPACE?.trim();
  const runtimeApiConfigured = Boolean(env.PUBLIC_API_URL || env.API_ORIGIN);
  const registeredRuntime = runtimeApiConfigured && Boolean(configuredWorkspace || production);
  const apiContent = env.CONTENT_SOURCE === "api" || env.CONTENT_SOURCE === "staging";
  if (!apiContent && !registeredRuntime) return declared ?? defaultDemoCapabilities;

  const workspace = configuredWorkspace;
  if (apiContent && !workspace) throw new Error("Set PUBLIC_WORKSPACE to load website capabilities.");
  const apiOrigin = (env.API_ORIGIN || env.CONTENT_API_ORIGIN)?.replace(/\/+$/, "");
  const baseUrl = env.PUBLIC_API_URL || (apiOrigin ? `${apiOrigin}/api` : undefined);
  if (!baseUrl) throw new Error("Set API_ORIGIN, CONTENT_API_ORIGIN or PUBLIC_API_URL to load website capabilities.");

  const site = env.PUBLIC_SITE?.trim() || undefined;
  const identity = workspace ? `${workspace}/${site ?? "main"}` : "the unscoped website";
  let response: SiteFeaturesResponse;
  try {
    const { apiFetch } = createApiClient({ baseUrl, workspace, site, fetch: patientFetch() });
    response = await apiFetch<SiteFeaturesResponse>(siteApiPaths.features());
  } catch (cause) {
    // The cause is written out rather than attached: a logged cause could repeat a secret from the address.
    throw new Error(`Could not load website capabilities for ${identity} from ${unreachable(baseUrl, cause)}.`);
  }

  const actual = configureSiteCapabilities(response?.features, "The platform API response");
  if ((actual.auth || actual.commerce || actual.forms) && !env.PUBLIC_API_URL && !env.API_ORIGIN) {
    throw new Error("Set API_ORIGIN or PUBLIC_API_URL for enabled runtime features. CONTENT_API_ORIGIN is build-only.");
  }
  if (declared && actual.features.join(",") !== declared.features.join(",")) {
    throw new Error(
      `Website capability mismatch for ${identity}. The API enables [${actual.features.join(", ")}], but this build expects [${declared.features.join(", ")}].`
    );
  }
  if (env.CONTENT_SOURCE === "api" && response.journalSource !== undefined) {
    const source = response.journalSource;
    if (typeof source !== "string" || source.length > 48 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(source) || source === (site ?? "main")) {
      throw new Error("Check the selected project journal source before rebuilding.");
    }
    return { ...actual, journalSource: source };
  }
  return actual;
}
