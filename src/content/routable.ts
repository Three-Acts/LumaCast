/**
 * The API's rule for a slug: it has to be one segment of an address. Anything
 * unusual beyond that (spaces, punctuation, any script) is live and must build.
 * So is a slash at either end, which the build drops from the address.
 * A lone surrogate is not text, so no address can spell it.
 */
export function isRoutableSlug(slug: string): boolean {
  const segment = trimSlashes(slug);
  return segment !== "" && segment !== "." && segment !== ".." && !/[/\\?#%\p{Cc}\p{Cs}]/u.test(segment) &&
    new TextEncoder().encode(segment).length <= 255;
}

const trimSlashes = (slug: string) => slug.replace(/^\/+|\/+$/g, "");

/**
 * The address of a record's page. The build composes accented characters in
 * folder names, and a browser would trim or encode a raw slug in its own way.
 */
export function pagePath(prefix: string, slug: string): string {
  return `${prefix}/${encodeURI(trimSlashes(slug).normalize("NFC"))}`;
}

const warned = new Set<string>();

/** Print each content problem once, however many pages read the same record. */
export function warnContent(message: string): void {
  if (warned.has(message)) return;
  warned.add(message);
  console.warn(`[three-acts] ${message}`);
}

const address = (slug: string) => trimSlashes(slug).normalize("NFC");

/** Which of two records keeps a shared address: the slug spelt as the address, then plain text order. */
function precedes(a: { id: string; slug: string }, b: { id: string; slug: string }) {
  const exact = (record: { slug: string }) => record.slug === address(record.slug);
  if (exact(a) !== exact(b)) return exact(a);
  return a.slug === b.slug ? a.id < b.id : a.slug < b.slug;
}

/**
 * The records that get a page, in the order given. Content saved before slugs
 * were checked must cost one page, never the whole build.
 */
export function routable<T extends { id: string; slug: string }>(
  collection: string, records: T[], title: (record: T) => string, warn = warnContent
): T[] {
  const owners = new Map<string, T>();
  const usable = records.filter((record) => {
    if (!isRoutableSlug(record.slug)) {
      warn(`Skipped a page. ${collection}: “${title(record)}” has the slug ${JSON.stringify(record.slug)}, which can't be a web address. Use letters, numbers and hyphens, then publish again.`);
      return false;
    }
    const owner = owners.get(address(record.slug));
    if (!owner || precedes(record, owner)) owners.set(address(record.slug), record);
    return true;
  });
  return usable.filter((record) => {
    const owner = owners.get(address(record.slug))!;
    if (owner === record) return true;
    warn(`Skipped a page. ${collection}: “${title(record)}” (${JSON.stringify(record.slug)}) and “${title(owner)}” (${JSON.stringify(owner.slug)}) have the same web address. Only “${title(owner)}” has a page. Change one slug, then publish again.`);
    return false;
  });
}
