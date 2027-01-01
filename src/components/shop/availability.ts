import { isPurchasable, type Product, type ProductAvailability } from "@three-acts/sdk/commerce";
import common from "../../text/common.json";

const LABELS: Record<ProductAvailability, string> = {
  in_stock: common.stock.inStock,
  low_stock: common.stock.lowStock,
  out_of_stock: common.stock.outOfStock,
  preorder: common.stock.preorder,
  discontinued: common.stock.discontinued
};

/** What a shopper is told: a product nobody can buy is out of stock, and the last few are low. The same rules as the SDK's English `availabilityLabel`. */
export function shownAvailability(product: Product, lowStockThreshold = 5): ProductAvailability {
  if (product.availability === "discontinued") return "discontinued";
  if (!isPurchasable(product)) return "out_of_stock";
  return product.availability === "in_stock" && product.inventory <= lowStockThreshold ? "low_stock" : product.availability;
}

/** Anything a shopper should notice before choosing: the last few, sold out, on pre-order or gone. */
export function isScarce(product: Product): boolean {
  return shownAvailability(product) !== "in_stock";
}

export function availabilityLabel(product: Product): string {
  return LABELS[shownAvailability(product)];
}
