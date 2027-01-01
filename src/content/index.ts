import type { ContentClient, PublishedContentClient } from "@three-acts/sdk/content";
import { createSiteContent } from "./source";

let client: ContentClient | undefined;

export function getContent(): ContentClient {
  return (client ??= createSiteContent({
    CONTENT_SOURCE: import.meta.env.CONTENT_SOURCE ?? process.env.CONTENT_SOURCE,
    CONTENT_API_ORIGIN: import.meta.env.CONTENT_API_ORIGIN ?? process.env.CONTENT_API_ORIGIN,
    API_ORIGIN: import.meta.env.API_ORIGIN ?? process.env.API_ORIGIN,
    PUBLIC_WORKSPACE: import.meta.env.PUBLIC_WORKSPACE,
    PUBLIC_SITE: import.meta.env.PUBLIC_SITE,
    SITE_LANGUAGE: import.meta.env.SITE_LANGUAGE,
    JOURNAL_SOURCE_SITE: import.meta.env.JOURNAL_SOURCE_SITE
  }));
}

export function getProjectContent(): PublishedContentClient {
  const content = getContent();
  if ((import.meta.env.CONTENT_SOURCE ?? process.env.CONTENT_SOURCE) !== "api") {
    throw new Error("Set CONTENT_SOURCE=api to read published project content.");
  }
  return content as PublishedContentClient;
}

export type { ContentClient } from "@three-acts/sdk/content";
