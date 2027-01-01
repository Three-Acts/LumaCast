import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge only knows Tailwind's own names. Without the ones in src/theme.css it keeps two
 * widths side by side (`max-w-content max-w-article`) and mistakes a text size for a colour.
 * tests/design-class-names.test.ts fails when a name from the theme is missing here.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "h2", "h3", "lede", "body", "small", "code"],
      spacing: [
        "0", "3xs", "2xs", "xs", "sm", "md", "lg", "xl", "2xl", "3xl", "4xl", "5xl", "6xl", "7xl",
        "gutter", "gap", "gap-y", "section-sm", "section-md", "section", "band",
        "header", "menu-height", "logo", "control", "control-sm"
      ],
      container: ["menu", "narrow", "measure", "article", "wide", "content"],
      tracking: ["ui", "eyebrow"]
    }
  }
});

export function cn(...classes: Array<string | false | null | undefined>) {
  return merge(classes.filter(Boolean).join(" "));
}
