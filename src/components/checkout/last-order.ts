import type { Order, PriceBreakdown } from "@three-acts/sdk/commerce";
import { isCollected } from "./checkout-details";
import { siteStorageScope } from "../../lib/website-env";

export type GuestReceipt = PriceBreakdown & Pick<
  Order,
  "orderNumber" | "status" | "paymentStatus" | "paymentMethod" | "items" | "discountCode"
> & { collection?: true };

const GUEST_RECEIPT_KEY = `three-acts:guest-receipt:v1${siteStorageScope}`;

/** Keep enough to show a guest receipt in this tab without storing identity or address data. */
export function writeGuestReceipt(order: Order): void {
  const {
    orderNumber, status, paymentStatus, paymentMethod, items, discountCode,
    currency, itemCount, merchandiseInclVat, subtotal, discountTotal, taxTotal, shippingTotal, total, freeShipping
  } = order;
  const receipt: GuestReceipt = {
    orderNumber, status, paymentStatus, paymentMethod, items, discountCode,
    currency, itemCount, merchandiseInclVat, subtotal, discountTotal, taxTotal, shippingTotal, total, freeShipping,
    ...(isCollected(order) ? { collection: true } : {})
  };
  try {
    window.sessionStorage.setItem(GUEST_RECEIPT_KEY, JSON.stringify(receipt));
  } catch {
    // The checkout succeeded even when the browser won't store the receipt.
  }
}

export function readGuestReceipt(orderNumber: string): GuestReceipt | undefined {
  try {
    const raw = window.sessionStorage.getItem(GUEST_RECEIPT_KEY);
    if (!raw) return undefined;
    const receipt = JSON.parse(raw) as GuestReceipt | null;
    if (receipt?.orderNumber !== orderNumber || !Array.isArray(receipt.items)) return undefined;
    return receipt;
  } catch {
    return undefined;
  }
}
