import { ApiRequestError } from "@three-acts/sdk";
import { createContentClient, createPublishedContent } from "@three-acts/sdk/content";
import { withProjectJournal } from "./journal";
import { patientFetch } from "./patient-fetch";

export type ContentEnvironment = {
  CONTENT_SOURCE?: string;
  CONTENT_API_ORIGIN?: string;
  API_ORIGIN?: string;
  PUBLIC_WORKSPACE?: string;
  PUBLIC_SITE?: string;
  /** The language this build renders. The website's default one when empty. */
  SITE_LANGUAGE?: string;
  /** Selected by the platform's website profile. */
  JOURNAL_SOURCE_SITE?: string;
};

// A blank website has no editorial collections. Only optional template sections
// may be absent. A missing site, invalid credentials or a server failure must stop the build.
async function optionalSection<T>(request: Promise<T>, empty: T): Promise<T> {
  try {
    return await request;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404 && error.code === "not_found") return empty;
    throw error;
  }
}

/** The redirect loader and every page use the same website identity and API origin. */
export function createSiteContent(env: ContentEnvironment) {
  const mode = env.CONTENT_SOURCE || "mock";
  const language = env.SITE_LANGUAGE || undefined;
  if (mode === "staging") {
    const snapshot = import("virtual:three-acts-staging").then(({ default: current }) => {
      if (!current) throw new Error("No staging snapshot loaded for this build.");
      return current;
    });
    return createContentClient({
      origin: "https://staging.invalid",
      language,
      async fetch(url) {
        const { redirects, collections } = await snapshot;
        const { pathname, searchParams } = new URL(url);
        if (pathname === "/api/content/redirects") return Response.json({ ok: true, data: { redirects } });
        const match = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(pathname);
        if (!match) throw new Error("Unsupported staging content request.");
        const id = decodeURIComponent(match[1]);
        const rows = Object.hasOwn(collections, id) ? collections[id] : [];
        const offset = Number(searchParams.get("offset") ?? 0);
        const limit = Number(searchParams.get("limit") ?? rows.length);
        return Response.json({ ok: true, data: { records: rows.slice(offset, offset + limit), total: rows.length } });
      }
    });
  }
  if (mode === "draft") {
    if (process.env.THREE_ACTS_DRAFT_WORKER !== "1" || process.env.VERCEL) {
      throw new Error("Draft data is only available inside the isolated preview worker.");
    }
    const transport = Promise.all([import("node:fs/promises"), import("./draft")])
      .then(async ([fs, { draftTransport }]) => draftTransport(JSON.parse(await fs.readFile(".draft-content.json", "utf8"))));
    return createContentClient({ origin: "http://draft.local", language, fetch: async (url) => (await transport)(url) });
  }
  if (mode === "mock") {
    return createContentClient({
      origin: "http://seed.local",
      language,
      fetch: async (url) => (await import("./demo/preview")).fetchDemoContent(url)
    });
  }
  if (mode !== "api") {
    throw new Error(`Unknown CONTENT_SOURCE "${mode}". Use "api", "staging" or "mock".`);
  }

  const origin = env.CONTENT_API_ORIGIN || env.API_ORIGIN;
  if (!origin) throw new Error("Set CONTENT_API_ORIGIN or API_ORIGIN to load published content.");
  const workspace = env.PUBLIC_WORKSPACE?.trim();
  if (!workspace) throw new Error("Set PUBLIC_WORKSPACE to the client workspace key.");

  const published = createPublishedContent({ origin, language, workspace, site: env.PUBLIC_SITE?.trim() || undefined, fetch: patientFetch() });
  const client: typeof published = {
    ...published,
    listArticles: () => optionalSection(published.listArticles(), []),
    getArticle: (slug) => optionalSection(published.getArticle(slug), null),
    listAuthors: () => optionalSection(published.listAuthors(), []),
    listArticleCategories: () => optionalSection(published.listArticleCategories(), []),
    listTestimonials: () => optionalSection(published.listTestimonials(), []),
    listFaqs: () => optionalSection(published.listFaqs(), [])
  };
  return env.JOURNAL_SOURCE_SITE ? withProjectJournal(client, env.JOURNAL_SOURCE_SITE) : client;
}
