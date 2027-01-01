import type { Product } from "@three-acts/sdk/commerce";
import { cn } from "../../lib/class-names";
import { Badge } from "../ui/badge";
import { availabilityLabel, isScarce } from "./availability";

type AvailabilityBadgeProps = {
  product: Product;
  className?: string;
};

/** A product's stock state: black when it could change a shopper's mind, an outline when there is plenty. */
export function AvailabilityBadge({ product, className }: AvailabilityBadgeProps) {
  return (
    <Badge.Root data-stock-for={product.slug} data-scarce={isScarce(product) || undefined}
      className={cn("data-scarce:bg-ink data-scarce:text-surface", className)}>
      {availabilityLabel(product)}
    </Badge.Root>
  );
}

export default AvailabilityBadge;
