import { loadSiteSettings } from "../content/loaders";
import { site } from "../site";
import { loadSite } from "./content";
import { guidePath, pageSlugs, route } from "./model";
import { staticPageMeta } from "../page-meta";

export async function indexPages() {
  if (import.meta.env.SITE_DRAFT || import.meta.env.SITE_STAGING || !(await loadSiteSettings()).allowIndexing)
    return [];
  const { guides, page } = await loadSite();
  const entries = [
    ...pageSlugs
      .filter((slug) => slug !== "docs")
      .map((slug) => ({
        path: route(slug),
        ...page(slug),
        title: slug === "home" ? page(slug).title + " " + page(slug).body : page(slug).title,
      })),
    ...guides.map((g) => ({ path: guidePath(g), ...g })),
  ];
  const pages = await Promise.all(
    entries.map(({ path, title, summary }) => staticPageMeta(path, { title, description: summary })),
  );
  return pages.flatMap(({ seo }) => {
    const url = new URL(seo.canonicalPath, site.url);
    return url.origin === site.url ? [{ url: url.href, title: seo.title }] : [];
  });
}
