import { listBookingPages, showsDemoBookings } from "./bookings";
import { LEGACY_SITE_FEATURES, parseSiteFeatures, type SiteFeature } from "@three-acts/sdk";

const demoPresets = {
  full: LEGACY_SITE_FEATURES,
  marketing: ["forms"],
  authenticated: ["auth", "forms"]
} satisfies Record<string, readonly SiteFeature[]>;

type SiteCapabilities = Readonly<{
  features: readonly SiteFeature[];
  auth: boolean;
  commerce: boolean;
  forms: boolean;
  orderHistory: boolean;
  analytics: boolean;
}>;

type CapabilityEnvironment = { SITE_FEATURES?: string; SITE_PRESET?: string };

export function configureSiteCapabilities(value: unknown, source: string): SiteCapabilities {
  let features: SiteFeature[];
  try {
    features = parseSiteFeatures(value);
  } catch (cause) {
    throw new Error(`${source} is invalid. ${cause instanceof Error ? cause.message : ""}`, { cause });
  }
  return {
    features,
    auth: features.includes("auth"),
    commerce: features.includes("commerce"),
    forms: features.includes("forms"),
    orderHistory: features.includes("order-history"),
    analytics: features.includes("analytics")
  };
}

/** Demo settings also serve as optional assertions against the API's live settings. */
export function declaredSiteCapabilities(env: CapabilityEnvironment): SiteCapabilities | undefined {
  const name = env.SITE_PRESET?.trim();
  if (env.SITE_FEATURES !== undefined) {
    if (name) throw new Error("Choose SITE_FEATURES or SITE_PRESET.");
    const raw = env.SITE_FEATURES.trim();
    return configureSiteCapabilities(raw ? raw.split(",").map((item) => item.trim()) : [], "SITE_FEATURES");
  }
  if (!name) return undefined;
  if (!Object.hasOwn(demoPresets, name)) {
    throw new Error(`Unknown SITE_PRESET "${name}". Choose full, marketing, authenticated or set SITE_FEATURES.`);
  }
  return configureSiteCapabilities(demoPresets[name as keyof typeof demoPresets], "SITE_PRESET");
}

export const defaultDemoCapabilities = configureSiteCapabilities(demoPresets.full, "Default demo profile");

declare const __THREE_ACTS_SITE_CAPABILITIES__: readonly SiteFeature[] | undefined;
export const siteCapabilities = typeof __THREE_ACTS_SITE_CAPABILITIES__ === "undefined"
  ? defaultDemoCapabilities
  : configureSiteCapabilities(__THREE_ACTS_SITE_CAPABILITIES__, "Built site profile");

/** The booking pages in this build, the list of them first. */
export const bookingPages = siteCapabilities.forms ? listBookingPages(import.meta.env?.SITE_DEMO_BOOKINGS) : [];

// These pages live outside src/pages so their routes and islands never enter
// the static manifest when the corresponding capability is disabled.
type OptionalRoute = readonly [pattern: string, file: string];
const optionalRoutes = {
  auth: [
    ["/account", "account.astro"],
    ["/account/password", "password.astro"],
    ["/sign-in", "sign-in.astro"],
    ["/sign-up", "sign-up.astro"]
  ],
  commerce: [
    ["/shop", "shop/index.astro"],
    ["/shop/[slug]", "shop/[slug].astro"],
    ["/shop/category/[slug]", "shop/category/[slug].astro"],
    ["/cart", "cart.astro"],
    ["/checkout", "checkout.astro"],
    ["/checkout/complete", "checkout/complete.astro"],
    ["/licenses", "licenses.astro"],
    ["/refunds", "refunds.astro"]
  ]
} satisfies Record<"auth" | "commerce", OptionalRoute[]>;

const routeCapabilities = ["auth", "commerce"] as const;

export function getOptionalRoutes(capabilities: SiteCapabilities, env: Record<string, string | undefined> = {}): OptionalRoute[] {
  const routes: OptionalRoute[] = routeCapabilities.flatMap((feature) => capabilities[feature] ? optionalRoutes[feature] : []);
  if (capabilities.forms) routes.push(...listBookingPages(showsDemoBookings(env)).map(({ path, file }): OptionalRoute => [path, file]));
  // A local training pilot targets one named website, even when builds share an environment.
  const workspace = env.PUBLIC_WORKSPACE?.trim();
  const site = env.PUBLIC_SITE?.trim() || "main";
  if (capabilities.auth && workspace && env.TRAINING_PILOT === `${workspace}/${site}` &&
      (env.API_ORIGIN || env.PUBLIC_API_URL) && !env.VERCEL_ENV && !env.VERCEL && env.THREE_ACTS_RELEASE !== "1" &&
      env.CONTENT_SOURCE !== "draft" && env.CONTENT_SOURCE !== "staging") {
    routes.push(["/training", "training.astro"]);
  }
  return routes;
}

function isSitePathEnabled(path: string, capabilities: SiteCapabilities): boolean {
  const root = path.split(/[/?#]/, 3)[1];
  return !routeCapabilities.some((feature) =>
    !capabilities[feature] && optionalRoutes[feature].some(([pattern]) => pattern.split("/", 3)[1] === root)
  );
}

/** Filter local links and redirects whose destination the profile omits. */
export function isSiteLinkEnabled(href: string, capabilities = siteCapabilities, from?: string): boolean {
  if (!from) return !href.startsWith("/") || isSitePathEnabled(href, capabilities);
  try {
    const current = new URL(from);
    const target = new URL(href, current);
    return current.origin !== target.origin || isSitePathEnabled(target.pathname, capabilities);
  } catch {
    return true;
  }
}

/** Narrow the local development proxy to the capabilities in the current build. */
export function runtimeApiPattern(profile: SiteCapabilities): string | undefined {
  const paths = [
    ...(profile.auth ? ["auth"] : []),
    ...(profile.forms ? ["forms"] : []),
    ...(profile.commerce ? ["shop"] : profile.orderHistory ? ["shop/orders"] : [])
  ];
  return paths.length ? paths.join("|") : undefined;
}
