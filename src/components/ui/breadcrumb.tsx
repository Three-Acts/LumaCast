/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes } from "react";
import { cn } from "../../lib/class-names";
import { localPath } from "../../lib/locale";
import text from "../../text/ui.json";

type BreadcrumbItem = {
  label: string;
  /** Omit on the current page — it renders as plain text with `aria-current="page"`. */
  href?: string;
};

type RootProps = Omit<HTMLAttributes<HTMLElement>, "children"> & {
  className?: string;
  items: BreadcrumbItem[];
};

/** Wayfinding trail above a page's title, e.g. Home / Shop / Single origin / Ethiopia Yirgacheffe. */
function Root({ items, className, ...props }: RootProps) {
  return (
    <nav aria-label={text.breadcrumb} className={cn("text-small text-ink", className)} {...props}>
      <ol className="flex flex-wrap items-center gap-xs">
        {items.map((item, index) => {
          const isLast = index === items.length - 1;
          return (
            <li key={`${item.label}-${index}`} className="flex items-center gap-xs">
              {index > 0 && (
                <span aria-hidden="true">/</span>
              )}
              {item.href && !isLast ? (
                <a href={localPath(item.href)} className="link-plain">
                  {item.label}
                </a>
              ) : (
                <span aria-current={isLast ? "page" : undefined} className={isLast ? "font-medium text-ink" : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

export const Breadcrumb = {
  Root
};

export type { BreadcrumbItem, RootProps as BreadcrumbRootProps };
