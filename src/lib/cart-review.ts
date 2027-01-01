import type { SavedCartStatus } from "@three-acts/sdk/commerce";
import common from "../text/common.json";
import text from "../text/saved-cart.json";

const save = { deviceOnly: true, action: common.actions.reviewCart, pending: common.cart.saving, ...text.save };

const merge = { deviceOnly: false, action: common.actions.reviewCarts, decline: common.cart.keepSeparate, ...text.merge };

/** The header, dialog and checkout islands must describe the same decision, even during a retry. */
export function cartReview(status: SavedCartStatus) {
  if (!("preview" in status)) return undefined;
  const { items, blocked, omittedCodes } = status.preview;
  const deviceOnly = !blocked && !omittedCodes.length && items.length > 0 &&
    items.every((line) => line.saved === 0 && line.guest > 0 && !line.alreadyAdded);
  return deviceOnly ? save : merge;
}
