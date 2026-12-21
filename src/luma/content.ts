import { createApiClient } from "@three-acts/sdk";
import { getContent } from "../content";
import { once } from "../content/loader-cache";
import { keys, prepare } from "./model";

export const loadSite = once(async () => {
  const client = getContent();
  const entries = await Promise.all(
    keys.map(async (key) => {
      const records = await client.listRecords("custom-" + key);
      return [key, records.map((record) => record.values)] as const;
    }),
  );
  let revision;
  if (
    entries.every(([, rows]) => !rows.length) &&
    (import.meta.env.CONTENT_SOURCE ?? process.env.CONTENT_SOURCE) === "api"
  ) {
    const { apiFetch } = createApiClient({
      baseUrl: (import.meta.env.CONTENT_API_ORIGIN || import.meta.env.API_ORIGIN) + "/api",
      workspace: import.meta.env.PUBLIC_WORKSPACE,
      site: import.meta.env.PUBLIC_SITE,
    });
    revision = (await apiFetch<{ revision: string }>("/site/revision")).revision;
  }
  return prepare(Object.fromEntries(entries), revision);
});
