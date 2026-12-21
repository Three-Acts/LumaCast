import { availabilityLabel, type Product } from "@three-acts/sdk/commerce";
import { Badge, type BadgeTone } from "../ui/badge";

/**
 * Tone per `Product["availability"]`, folding "in stock but at/under the
 * low-stock threshold" into the same warning tone `availabilityLabel` uses
 * for its "Low stock" text (see `@three-acts/sdk/commerce`'s `pricing.ts`).
 */
function toneFor(product: Product, label: string): BadgeTone {
  if (product.availability === "in_stock") {
    return label === "Low stock" ? "warning" : "success";
  }
  if (product.availability === "low_stock") {
    return "warning";
  }
  if (product.availability === "preorder") {
    return "accent";
  }
  if (product.availability === "out_of_stock") {
    return "danger";
  }
  return "neutral";
}

type AvailabilityBadgeProps = {
  product: Product;
  className?: string;
};

/** A product's stock state as a Badge — "In stock", "Low stock", "Out of stock", "Available for pre-order". */
export function AvailabilityBadge({ product, className }: AvailabilityBadgeProps) {
  const label = availabilityLabel(product);
  return (
    <Badge.Root tone={toneFor(product, label)} data-stock-for={product.slug} className={className}>
      {label}
    </Badge.Root>
  );
}

export default AvailabilityBadge;
