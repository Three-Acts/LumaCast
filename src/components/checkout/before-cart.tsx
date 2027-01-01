import type { ReactNode } from "react";
import { StalledHelp } from "../ui/stalled-help";
import text from "../../text/cart.json";

/**
 * The built HTML of a cart or checkout holds both answers, and a script run
 * before the first paint shows one (see `cart-before-paint.astro`).
 */
export function BeforeCart({ empty, loading }: { empty: ReactNode; loading: string }) {
  return (
    <>
      <div className="when-cart-empty noscript:hidden">{empty}</div>
      {/* No display utility here: it would outrank the rule that hides this. */}
      <div className="while-cart-loads noscript:hidden">
        <div className="flex flex-col gap-lg">
          <p className="text-body text-ink">{loading}</p>
          <StalledHelp>{text.notLoaded}</StalledHelp>
        </div>
      </div>
    </>
  );
}
