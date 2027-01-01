import { useCart } from "@three-acts/sdk/commerce/react";
import { cn } from "../../lib/class-names";
import { AppProviders } from "../../lib/providers";
import { currentPage, localPath } from "../../lib/locale";
import { header } from "../../text/common.json";

const LINK_CLASS = "link-plain link-mark inline-flex items-center gap-xs whitespace-nowrap text-body text-ink";

function CartButtonInner({ path }: { path: string }) {
  const { itemCount } = useCart();
  return (
    <a href={localPath("/cart")} aria-current={currentPage("/cart", path)} className={LINK_CLASS}>
      {header.cart}
      {itemCount > 0 && (
        <span
          className={cn("inline-flex min-w-lg items-center justify-center rounded-control border border-ink bg-ink px-2xs text-small leading-none text-surface")}
        >
          {itemCount}
        </span>
      )}
    </a>
  );
}

/**
 * Header cart link with a live item-count badge. Wrapped in `AppProviders`
 * (see `src/lib/providers.tsx`) so it shares `cartStore` with every other
 * island on the page/site. During SSR (and before hydration) `useCart()`
 * reads the store's zero-item server snapshot, so this renders a plain
 * "Cart" link with no badge — the correct zero-JS fallback.
 */
export function CartButton({ path }: { path: string }) {
  return (
    <AppProviders>
      <CartButtonInner path={path} />
    </AppProviders>
  );
}

export default CartButton;
