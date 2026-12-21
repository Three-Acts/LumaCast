# Shared project images

Use a project collection for a portal that should show images published on a sibling site. The API must assign both websites to the same explicit project, configure its shared source and include the collection in its allowlist. Both sites should use the same public Cloudflare media origin.

This example renders the first published article cover in an Astro page.

```astro
---
import { createPublishedContent } from "@three-acts/sdk/content";
import { parseImageValue } from "@three-acts/sdk/cms";
import { Image } from "../components/ui/image";

const content = createPublishedContent({
  origin: import.meta.env.CONTENT_API_ORIGIN || import.meta.env.API_ORIGIN,
  workspace: import.meta.env.PUBLIC_WORKSPACE,
  site: import.meta.env.PUBLIC_SITE
});
const [article] = await content.listProjectRecords("articles");
const cover = parseImageValue(article?.values.coverImage);
---
{article && cover && <Image projectRecord={article} src={cover.src} alt={cover.alt ?? ""} />}
```

The SDK associates the original record with the source website and the URLs found in the media fields declared by the API. The Web helper checks the reader's workspace and site, the configured HTTPS origin and the source's object path. Standard images continue to use the current site's own namespace.

Call `projectMediaUrl(record, src)` at build time for a custom template or file link. Handle an undefined result by omitting the link or image. Copies, JSON serialization and client hydration lose the association, so resolve a URL before passing data into an island. The server grants access only to published content. Never put private downloads in shared collections.

## Rebuilding a portal

Treat every other website in the configured project as a dependent site. Rebuild those sites after publishing shared edits or changing the sharing configuration. The build marker includes the designated source and its publication revision. A newer source revision means the dependent needs a new build, even if the source edit was in another collection. Schedule dependent builds through the site's deployment workflow. Sharing content alone does not start them.

Before removing a shared source, copy the content and any required images, change the project binding, rebuild all readers and check their live markers and images. API retirement is blocked while the binding still names that source.
