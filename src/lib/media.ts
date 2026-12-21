import type { CmsRecord } from "@three-acts/sdk/cms";
import { resolveMediaUrl } from "@three-acts/sdk/content";

/** Media references must match the site's Cloudflare origin and object namespace. */
export function mediaUrl(
  source?: string,
  origin = import.meta.env?.PUBLIC_MEDIA_ORIGIN,
  workspace = import.meta.env?.PUBLIC_WORKSPACE,
  site = import.meta.env?.PUBLIC_SITE || "main"
): string | undefined {
  return resolveMediaUrl(source, { origin, workspace, site }).url;
}

/** Resolve a shared image while the original published record is in scope at build time. */
export function projectMediaUrl(
  record: CmsRecord,
  source: string | undefined,
  origin = import.meta.env?.PUBLIC_MEDIA_ORIGIN,
  workspace = import.meta.env?.PUBLIC_WORKSPACE,
  site = import.meta.env?.PUBLIC_SITE || "main"
): string | undefined {
  return resolveMediaUrl(source, { origin, workspace, site }, record).url;
}
