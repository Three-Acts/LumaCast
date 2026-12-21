import { isPurchasable, MAX_CART_LINES, MAX_CART_QUANTITY, type CartMutationResult, type CartPersistence, type Product } from "@three-acts/sdk/commerce";

type Stock = Pick<Product, "availability" | "inventory">;

export const lineLimitMessage = `One checkout can include up to ${MAX_CART_LINES} different items. Remove an item to add another.`;

/** Prefer the existing local recovery notice and the member's single save action. */
export function addRejectionMessage(
  reason: CartMutationResult["reason"], persistence: CartPersistence, saveTarget: "member" | "browser"
): string {
  if (reason === "line-limit") return lineLimitMessage;
  if (reason !== "conflict") return "";
  if (saveTarget === "browser" && persistence === "conflict") return "";
  if (saveTarget === "member" && persistence !== "saved") {
    return "We couldn’t add this item. Check the saved cart notice above before trying again.";
  }
  return "Your cart changed. Review it before adding this item again.";
}

export function unitLimit(product: Stock): number {
  if (!isPurchasable(product)) return 0;
  return product.availability === "preorder" ? MAX_CART_QUANTITY : Math.min(MAX_CART_QUANTITY, product.inventory);
}

export function fullCartMessage(product: Stock): string {
  const count = unitLimit(product);
  if (count === MAX_CART_QUANTITY) return `You’ve reached the limit of ${count} per order.`;
  if (count === 1) return "The last available unit is in your cart.";
  if (count === 2) return "Both available units are in your cart.";
  return `All ${count} available units are in your cart.`;
}
