import { availabilityLabel, isPurchasable } from "@three-acts/sdk/commerce";
import { getCatalogue, subscribeCatalogue } from "../checkout/product-catalogue";

/** These are static Astro cards, so only the live badge text needs updating. */
export function watchStockBadges() {
  const badges = document.querySelectorAll<HTMLElement>("[data-stock-for]");
  if (!badges.length) return;
  function update() {
    const { status, products } = getCatalogue();
    for (const badge of badges) {
      const product = products?.get(badge.dataset.stockFor!);
      if (status === "error") badge.textContent = "Check availability";
      else if (status === "ready") {
        badge.textContent = !product ? "Unavailable" : isPurchasable(product) ? availabilityLabel(product) : "Sold out";
      }
    }
  }
  subscribeCatalogue(update);
  update();
}
