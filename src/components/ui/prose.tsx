/* eslint-disable react-refresh/only-export-components */
import { Fragment, type HTMLAttributes, type ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { isExternalHref, isSafeHref, parseArticleBody, type ArticleInline } from "@three-acts/sdk/content";
import { isSiteLinkEnabled } from "../../site-capabilities";

const linkClass = "text-ink underline decoration-hairline underline-offset-sm hover:no-underline";

/** Inline formatting from the shared body AST. Text is always a React text node, never HTML. */
function renderInline(nodes: readonly ArticleInline[], keyPrefix: string): ReactNode[] {
  return nodes.map((node, index) => {
    const key = `${keyPrefix}-${index}`;

    switch (node.type) {
      case "text":
        return <Fragment key={key}>{node.text}</Fragment>;
      case "br":
        return <br key={key} />;
      case "strong":
        return <strong key={key} className="font-medium">{renderInline(node.children, key)}</strong>;
      case "em":
        return <em key={key}>{renderInline(node.children, key)}</em>;
      case "code":
        return <code key={key} className="bg-block px-2xs py-3xs font-mono text-code">{node.text}</code>;
      case "link":
        // The parser already drops unsafe hrefs; the renderer checks again so no AST can produce one.
        return isSafeHref(node.href) && isSiteLinkEnabled(node.href, undefined, import.meta.env?.SITE) ? (
          <a key={key} href={node.href} className={linkClass} {...(isExternalHref(node.href) ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
            {renderInline(node.children, key)}
          </a>
        ) : (
          <Fragment key={key}>{renderInline(node.children, key)}</Fragment>
        );
    }
  });
}

type ProseProps = HTMLAttributes<HTMLDivElement> & {
  className?: string;
  /**
   * Long-form text in the shared body format (`@three-acts/sdk/content`'s
   * `parseArticleBody`): `## `/`### ` headings, `- `/`1. ` lists, `> `
   * quotes, `**strong**`, `*emphasis*`, `` `code` ``, `[links](/path)` and
   * autolinked bare URLs/paths. HTML is never interpreted.
   */
  body: string;
};

/**
 * Renders long-form text (article bodies, product descriptions, FAQ
 * answers) as real, accessible HTML — never `dangerouslySetInnerHTML`. The
 * CMS editor writes the same format and its preview renders the same AST,
 * so this is the one place the site turns it into headings, lists,
 * quotes, paragraphs and links.
 */
function Root({ body, className, ...props }: ProseProps) {
  const blocks = parseArticleBody(body);

  return (
    <div className={cn("flex flex-col gap-lg text-body text-ink", className)} {...props}>
      {blocks.map((block, blockIndex) => {
        const key = `b${blockIndex}`;

        if (block.type === "h2") {
          return (
            <h2 key={key} className="mt-xs text-h3 font-medium text-ink first:mt-0">
              {renderInline(block.children, key)}
            </h2>
          );
        }
        if (block.type === "h3") {
          return (
            <h3 key={key} className="mt-2xs text-lede font-medium text-ink first:mt-0">
              {renderInline(block.children, key)}
            </h3>
          );
        }
        if (block.type === "ul" || block.type === "ol") {
          const List = block.type === "ul" ? "ul" : "ol";
          return (
            <List key={key} className={block.type === "ul" ? "flex list-disc flex-col gap-xs pl-lg marker:text-ink" : "flex list-decimal flex-col gap-xs pl-lg marker:text-ink"}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item, `${key}-${itemIndex}`)}</li>
              ))}
            </List>
          );
        }
        if (block.type === "quote") {
          return (
            <blockquote key={key} className="flex flex-col gap-sm border-l-thick border-line-strong pl-lg">
              {block.paragraphs.map((paragraph, paragraphIndex) => (
                <p key={paragraphIndex}>{renderInline(paragraph, `${key}-${paragraphIndex}`)}</p>
              ))}
            </blockquote>
          );
        }
        return <p key={key}>{renderInline(block.children, key)}</p>;
      })}
    </div>
  );
}

export const Prose = {
  Root
};

export type { ProseProps };
