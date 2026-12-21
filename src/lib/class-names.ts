import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge classifies unknown `text-*` values as colors, so a custom font
 * size (`text-field`) and a custom color (`text-ink`) look like the same
 * conflict group and one gets dropped. Registering the project's `--text-*`
 * scale keeps size and color independent. The other entries let named layout
 * tokens (`w-pane`, `max-w-viewport`, `tracking-label`, ...) dedupe against
 * their numeric siblings instead of both surviving in the class string.
 *
 * Keep these classes aligned with the website design tokens in src/theme.css.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["micro", "ui", "ui-lg", "title", "field", "display", "h2", "h3", "lede", "body", "small"],
      spacing: ["bar", "control", "control-sm", "pane", "select-col", "col-min", "modal-max-h", "hero"],
      container: ["viewport", "viewport-tight"],
      tracking: ["label", "eyebrow"],
      leading: ["display"]
    }
  }
});

export function cn(...classes: Array<string | false | null | undefined>) {
  return merge(classes.filter(Boolean).join(" "));
}
