/** Routing identifiers are public. The shared API authorises each request independently. */
export const workspace = import.meta.env?.PUBLIC_WORKSPACE?.trim() || undefined;
export const siteSlug = import.meta.env?.PUBLIC_SITE?.trim() || undefined;
export const siteStorageScope = workspace ? `:${workspace}/${siteSlug ?? "main"}` : "";

export const transportOptions = {
  baseUrl: import.meta.env?.PUBLIC_API_URL,
  workspace,
  site: siteSlug,
  // Preserve the real website layout while keeping test traffic off live accounts, forms and payments.
  fetch: import.meta.env?.SITE_READ_ONLY
    ? async () => Response.json({ ok: false, error: {
      code: import.meta.env?.SITE_DRAFT ? "draft_preview_read_only" : "staging_read_only",
      message: import.meta.env?.SITE_DRAFT ? "This draft preview is read-only." : "This staging site is read-only."
    } }, { status: 403 })
    : undefined
};
