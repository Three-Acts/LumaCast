import type { CmsRecord } from "@three-acts/sdk/cms";
import type { ContentFetch } from "@three-acts/sdk/content";

/** Keep the website's existing SDK mappers and pagination, changing only the data source. */
export function draftTransport(collections: Record<string, CmsRecord[]>): ContentFetch {
  return async (url) => {
    const request = new URL(url);
    if (request.pathname === "/api/content/redirects") {
      return Response.json({ ok: true, data: { redirects: [] } });
    }
    const match = /^\/api\/content\/collections\/([^/]+)\/records$/.exec(request.pathname);
    if (!match) throw new Error("Unsupported draft content request.");
    const id = decodeURIComponent(match[1]);
    const rows = Object.hasOwn(collections, id) ? collections[id] : [];
    const offset = Number(request.searchParams.get("offset") ?? 0);
    const limit = Number(request.searchParams.get("limit") ?? rows.length);
    return Response.json({ ok: true, data: { records: rows.slice(offset, offset + limit), total: rows.length } });
  };
}
