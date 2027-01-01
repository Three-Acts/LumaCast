type BuildKind = { draft?: boolean; staging?: boolean; preview?: boolean };

/**
 * Whether a build must stay out of search engines whatever the site's own
 * `allowIndexing` says. Drafts and one-record previews always stay out. An
 * ordinary staging build opens only on an explicit `allowStagingIndexing`,
 * which older APIs do not send.
 */
export function isClosedBuild({ draft, staging, preview }: BuildKind, settings?: Record<string, unknown>): boolean {
  if (draft) return true;
  return Boolean(staging) && (Boolean(preview) || settings?.allowStagingIndexing !== true);
}

/** The production origin that staged pages name as canonical. Undefined until production has an address. */
export function productionOrigin(url: unknown): string | undefined {
  const parsed = typeof url === "string" ? URL.parse(url) : null;
  return parsed && (parsed.protocol === "https:" || parsed.protocol === "http:") ? parsed.origin : undefined;
}
