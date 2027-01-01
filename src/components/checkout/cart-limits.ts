import { isPurchasable, MAX_CART_LINES, MAX_CART_QUANTITY, type CartMutationResult, type CartPersistence, type Product } from "@three-acts/sdk/commerce";
import { formatCount } from "../../lib/format";
import { fill } from "../../lib/text";
import text from "../../text/cart.json";

type Stock = Pick<Product, "availability" | "inventory">;

export const lineLimitMessage = formatCount(text.limits.differentItems, MAX_CART_LINES);

/** Prefer the existing local recovery notice and the member's single save action. */
export function addRejectionMessage(
  reason: CartMutationResult["reason"], persistence: CartPersistence, saveTarget: "member" | "browser"
): string {
  if (reason === "line-limit") return lineLimitMessage;
  if (reason !== "conflict") return "";
  if (saveTarget === "browser" && persistence === "conflict") return "";
  if (saveTarget === "member" && persistence !== "saved") {
    return text.limits.notAdded;
  }
  return text.limits.cartChanged;
}

export function unitLimit(product: Stock): number {
  if (!isPurchasable(product)) return 0;
  return product.availability === "preorder" ? MAX_CART_QUANTITY : Math.min(MAX_CART_QUANTITY, product.inventory);
}

export function fullCartMessage(product: Stock): string {
  const count = unitLimit(product);
  if (count === MAX_CART_QUANTITY) return fill(text.limits.perOrder, { count });
  if (count === 1) return text.limits.lastUnit;
  if (count === 2) return text.limits.bothUnits;
  return formatCount(text.limits.allUnits, count);
}
