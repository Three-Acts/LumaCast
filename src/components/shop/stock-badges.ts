import { isPurchasable } from "@three-acts/sdk/commerce";
import common from "../../text/common.json";
import { getCatalogue, subscribeCatalogue } from "../checkout/product-catalogue";
import { availabilityLabel, isScarce } from "./availability";

/** These are static Astro cards, so only the live badges need updating. */
export function watchStockBadges() {
  const badges = document.querySelectorAll<HTMLElement>("[data-stock-for]");
  if (!badges.length) return;
  function update() {
    const { status, products } = getCatalogue();
    if (status !== "ready" && status !== "error") return;
    for (const badge of badges) {
      const product = products?.get(badge.dataset.stockFor!);
      badge.textContent = status === "error" ? common.actions.checkAvailability
        : !product ? common.stock.unavailable : isPurchasable(product) ? availabilityLabel(product) : common.stock.soldOut;
      badge.toggleAttribute("data-scarce", status === "ready" && (!product || isScarce(product)));
    }
  }
  subscribeCatalogue(update);
  update();
}
