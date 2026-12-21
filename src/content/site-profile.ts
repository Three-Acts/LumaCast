import { createApiClient, siteApiPaths, type SiteFeaturesResponse } from "@three-acts/sdk";
import { configureSiteCapabilities, declaredSiteCapabilities, defaultDemoCapabilities } from "../site-capabilities";
import type { ContentEnvironment } from "./source";

type ProfileEnvironment = ContentEnvironment & {
  PUBLIC_API_URL?: string;
  SITE_FEATURES?: string;
  SITE_PRESET?: string;
};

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
  const { apiFetch } = createApiClient({ baseUrl, workspace, site });
  let response: SiteFeaturesResponse;
  try {
    response = await apiFetch<SiteFeaturesResponse>(siteApiPaths.features());
  } catch (cause) {
    throw new Error(`Could not load website capabilities for ${identity} from the platform API.`, { cause });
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
