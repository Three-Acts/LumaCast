/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { localPath } from "../../lib/locale";

type RootProps = Omit<HTMLAttributes<HTMLElement>, "title"> & {
  className?: string;
  title: ReactNode;
  /** A short prefix like "01", set top-left above the title. */
  mark?: ReactNode;
  description?: ReactNode;
  /** Renders the tile as an `<a>` when given; a plain `<div>` otherwise. */
  href?: string;
};

const BASE = "flex w-full flex-col justify-between gap-xl self-stretch rounded-card border border-line-strong bg-surface p-xl desktop:aspect-tile desktop:p-2xl";

/** The bordered feature tile, square on a desktop: a `mark` top-left, `title`/`description` bottom-left. Used for value/feature grids (no photos). */
function Root({ title, mark, description, href, className, ...props }: RootProps) {
  const content = (
    <>
      {mark && (
        <span aria-hidden="true" className="text-small text-ink">
          {mark}
        </span>
      )}
      <span className="flex flex-col gap-2xs">
        <span className="text-body font-medium text-ink">{title}</span>
        {description && <span className="text-small text-ink">{description}</span>}
      </span>
    </>
  );

  if (href) {
    return (
      <a href={localPath(href)} className={cn(BASE, "focus-ring hover:frame active:frame", className)} {...(props as HTMLAttributes<HTMLAnchorElement>)}>
        {content}
      </a>
    );
  }

  return (
    <div className={cn(BASE, className)} {...props}>
      {content}
    </div>
  );
}

export const Tile = {
  Root
};

export type { RootProps as TileRootProps };
