/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/class-names";
import { Typography } from "../ui/typography";

type RootProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
  className?: string;
};

/** A page section's outer `<section>` — no frame, no borders: bands run edge to edge of the viewport. Nest Section.Container inside to centre and constrain the content. */
function Root({ children, className, ...props }: RootProps) {
  return (
    <section className={cn("py-section-sm min-landscape:py-section-md desktop:py-section", className)} {...props}>
      {children}
    </section>
  );
}

type ContainerProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
  className?: string;
};

/** The Relume-style content container: centred, capped at `max-w-content` (98rem), 5% side padding. Nothing else sets a max-width or draws a border around it. */
function Container({ children, className, ...props }: ContainerProps) {
  return (
    <div className={cn("mx-auto w-full max-w-content px-gutter", className)} {...props}>
      {children}
    </div>
  );
}

type HeaderProps = HTMLAttributes<HTMLDivElement> & {
  className?: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  /** `h1` when this header names the page. Every page has exactly one. */
  titleAs?: "h1" | "h2";
  lede?: ReactNode;
  /** A button/link rendered beside (or below, when centered) the title — "View all", "Sort by". */
  action?: ReactNode;
  align?: "left" | "center";
};

/** A section's heading block: eyebrow + title + optional lede, with an optional action slot. Use once at the top of a Section.Container. */
function Header({ eyebrow, title, titleAs, lede, action, align = "left", className, ...props }: HeaderProps) {
  const centered = align === "center";
  return (
    <div
      className={cn(
        "mb-4xl flex flex-col gap-xl desktop:mb-6xl",
        centered ? "items-center text-center" : "items-start text-start min-landscape:flex-row min-landscape:items-end min-landscape:justify-between",
        className
      )}
      {...props}
    >
      <div className={cn("flex max-w-article flex-col gap-md", centered && "items-center")}>
        {eyebrow && <Typography.Eyebrow className={centered ? "justify-center" : undefined}>{eyebrow}</Typography.Eyebrow>}
        <Typography.Title as={titleAs}>{title}</Typography.Title>
        {lede && <Typography.Lede className={centered ? "mx-auto" : undefined}>{lede}</Typography.Lede>}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export const Section = {
  Container,
  Header,
  Root
};

export type { ContainerProps, HeaderProps, RootProps };
