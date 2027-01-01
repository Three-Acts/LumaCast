/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes } from "react";
import type { Author } from "@three-acts/sdk/content";
import { cn } from "../../lib/class-names";
import { Avatar } from "../ui/avatar";
import { pagePath } from "../../content/routable";
import { localPath } from "../../lib/locale";
import text from "../../text/journal.json";

type AuthorSocialLink = { label: string; href: string };

/** `Author`'s social fields resolved into real hrefs — `websiteUrl`/`linkedinUrl` pass through, handles get their platform's URL prefix. Mirrors `page-meta/builders.ts`'s `authorMeta` `sameAs` list. */
export function authorSocialLinks(author: Author): AuthorSocialLink[] {
  const links: AuthorSocialLink[] = [];
  if (author.websiteUrl) links.push({ label: text.author.website, href: author.websiteUrl });
  if (author.xHandle) links.push({ label: "X", href: `https://x.com/${author.xHandle.replace(/^@/, "")}` });
  if (author.instagramHandle) links.push({ label: "Instagram", href: `https://www.instagram.com/${author.instagramHandle.replace(/^@/, "")}` });
  if (author.linkedinUrl) links.push({ label: "LinkedIn", href: author.linkedinUrl });
  return links;
}

function truncate(value: string, max: number): string {
  if (value.length <= max) {
    return value;
  }
  const cut = value.slice(0, max);
  const lastSpace = cut.lastIndexOf(" ");
  return `${cut.slice(0, lastSpace > 0 ? lastSpace : max).trimEnd()}…`;
}

type AuthorCardProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  className?: string;
  author: Author;
};

/** The "written by" module at the end of an article: avatar, name (linked to `/authors/:slug`), role, a bio excerpt, and social links, in a 1px black border on white. */
function Root({ author, className, ...props }: AuthorCardProps) {
  const links = authorSocialLinks(author);

  return (
    <figure
      className={cn(
        "flex flex-col gap-lg border border-line-strong rounded-card bg-surface p-xl min-landscape:flex-row min-landscape:items-start min-landscape:gap-xl desktop:p-2xl",
        className
      )}
      {...props}
    >
      <Avatar.Root name={author.name} portrait={author.avatar} size="lg" />
      <figcaption className="flex flex-1 flex-col gap-xs">
        <p className="text-small uppercase tracking-eyebrow text-ink">{text.article.writtenBy}</p>
        <a href={localPath(pagePath("/authors", author.slug))} className="link-plain text-h3 font-medium text-ink">
          {author.name}
        </a>
        {author.role && <p className="text-small text-ink">{author.role}</p>}
        {author.bio && <p className="text-body text-ink">{truncate(author.bio, 220)}</p>}
        {links.length > 0 && (
          <ul className="mt-2xs flex flex-wrap gap-md">
            {links.map((link) => (
              <li key={link.label}>
                <a
                  href={link.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="link-text text-small text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        )}
      </figcaption>
    </figure>
  );
}

export const AuthorCard = {
  Root
};

export type { AuthorCardProps, AuthorSocialLink };
