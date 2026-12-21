import type { CmsRecord } from "@three-acts/sdk/cms";
import type { ContentFetch, RedirectRule } from "@three-acts/sdk/content";
import fixture from "./published.json";

type DemoRecord = Omit<CmsRecord, "publishStatus" | "liveValues">;
const collections: Readonly<Record<string, readonly DemoRecord[]>> = fixture.collections;

function demoPage(url: URL, records: readonly DemoRecord[]) {
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? records.length);
  return {
    records: records.slice(offset, offset + limit).map((record): CmsRecord => ({
      ...record,
      publishStatus: "published"
    })),
    total: records.length
  };
}

/** Serves the template's published examples through the SDK's content transport when offline. */
export const fetchDemoContent: ContentFetch = async (url) => {
  const request = new URL(url);
  if (request.pathname === "/api/content/redirects") {
    return Response.json({ ok: true, data: { redirects: fixture.redirects as RedirectRule[] } });
  }

  const route = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(request.pathname);
  const collection = route && decodeURIComponent(route[1]);
  if (collection && Object.hasOwn(collections, collection)) {
    return Response.json({ ok: true, data: demoPage(request, collections[collection]) });
  }
  return Response.json({ ok: false, error: { code: "not_found", message: "Unknown demo content collection." } }, { status: 404 });
};
