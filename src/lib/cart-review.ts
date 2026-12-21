import type { SavedCartStatus } from "@three-acts/sdk/commerce";

const save = {
  deviceOnly: true,
  message: "This device has items you can save to your account.",
  action: "Review cart",
  resume: "Review your cart to continue",
  pending: "Saving your cart…",
  title: "Save this cart to your account?",
  introduction: "Save these items to continue shopping on any device.",
  alternative: "If you keep them on this device, your account cart will start empty. Sign out to use these items again.",
  accept: "Save to account",
  decline: "Keep on this device"
};

const merge = {
  deviceOnly: false,
  message: "Review the items on this device before continuing.",
  action: "Review carts",
  resume: "Review your carts to continue",
  pending: "Combining your carts…",
  title: "Review your carts",
  introduction: "Combine the items on this device with your saved cart, or keep both carts separate.",
  alternative: "If you keep them separate, you’ll use your saved cart now. This device’s cart will be here when you sign out.",
  accept: "Combine these carts",
  decline: "Keep carts separate"
};

/** The header, dialog and checkout islands must describe the same decision, even during a retry. */
export function cartReview(status: SavedCartStatus) {
  if (!("preview" in status)) return undefined;
  const { items, blocked, omittedCodes } = status.preview;
  const deviceOnly = !blocked && !omittedCodes.length && items.length > 0 &&
    items.every((line) => line.saved === 0 && line.guest > 0 && !line.alreadyAdded);
  return deviceOnly ? save : merge;
}
