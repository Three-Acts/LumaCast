import { isPurchasable, isSellingPrice, type Order, type OrderLineItem, type Product } from "@three-acts/sdk/commerce";

// Only the standalone sample offers have an unambiguous upgrade path.
const tiers = [
  { name: "Single-Site", slug: "single-site-license", sku: "TA-LIC-SINGLE", scope: "One production site" },
  { name: "Agency", slug: "agency-license", sku: "TA-LIC-AGENCY", scope: "Unlimited client sites for one agency" },
  { name: "Unlimited", slug: "unlimited-license", sku: "TA-LIC-UNLIMITED", scope: "Unlimited sites, brands and team seats" }
] as const;

type Tier = (typeof tiers)[number];
export type Licence = {
  tier: Tier;
  orderNumber: string;
  updatesEnd: Date;
  updatesEnded: boolean;
  creditCents: number;
};
type LicenceReview = { reason: string; orderNumber?: string };

function mentionsLicence(item: OrderLineItem) {
  return tiers.some((tier) => item.slug === tier.slug || item.sku === tier.sku)
    || ["complete-template-bundle", "starter-bundle", "agency-bundle"].includes(item.slug)
    || ["TA-BUN-COMPLETE", "TA-BUN-STARTER", "TA-BUN-AGENCY"].includes(item.sku);
}

function anniversary(placedAt: string, now: number): Date | undefined {
  const end = new Date(placedAt);
  if (!Number.isFinite(end.getTime()) || end.getTime() > now ||
      !/^\d{4}-\d\d-\d\dT/.test(placedAt) || end.toISOString().slice(0, 10) !== placedAt.slice(0, 10)) return;
  const month = end.getUTCMonth();
  end.setUTCFullYear(end.getUTCFullYear() + 1);
  if (end.getUTCMonth() !== month) end.setUTCDate(0); // Leap day falls back to 28 February.
  return end;
}

const cents = (amount: number) => Math.round(amount * 100);

/** The sample has no shipping or VAT. A line total precedes the order discount. */
function paidCredit(order: Order, item: OrderLineItem) {
  const { merchandiseInclVat, subtotal, discountTotal, total } = order;
  if (order.currency !== "USD" || item.currency !== order.currency || order.shippingTotal !== 0 ||
      order.taxTotal !== 0 || order.itemCount !== 1 || item.quantity !== 1 || order.items.length !== 1 ||
      ![item.unitPrice, item.lineTotal, merchandiseInclVat, subtotal, discountTotal, total].every(isSellingPrice)) return;
  if (item.unitPrice !== item.lineTotal || item.lineTotal !== merchandiseInclVat || merchandiseInclVat !== subtotal ||
      total <= 0 || cents(subtotal) - cents(discountTotal) !== cents(total)) return;
  return cents(total);
}

/** A support estimate only. Order history cannot prove a credit has never been used. */
export function sampleLicence(orders: readonly Order[], now = Date.now()): Licence | LicenceReview | undefined {
  const matches = orders.filter((order) => order.items.some(mentionsLicence));
  if (!matches.length) return;
  if (matches.length !== 1) return { reason: "Several orders include licences. We need to check which one applies." };
  const [order] = matches;
  const { orderNumber, status, paymentStatus, refundedTotal } = order;
  if (status === "cancelled" || status === "refunded" || paymentStatus === "refunded" ||
      paymentStatus === "partially_refunded" || (refundedTotal !== undefined && refundedTotal !== 0)) {
    return { orderNumber, reason: "A cancellation or refund affects this order. We need to check your coverage." };
  }
  if (status !== "fulfilled" || paymentStatus !== "paid") {
    return { orderNumber, reason: "Coverage can be checked after payment and fulfilment." };
  }

  const [item] = order.items;
  const tier = tiers.find((entry) => item.slug === entry.slug && item.sku === entry.sku);
  const updatesEnd = anniversary(order.placedAt, now);
  const creditCents = paidCredit(order, item);
  // The order mapper can omit malformed items. An incomplete history may hide a prior upgrade.
  const incomplete = orders.some((entry) => !entry.items.length ||
    entry.itemCount !== entry.items.reduce((sum, line) => sum + line.quantity, 0));
  if (!orderNumber.trim() || !tier || !updatesEnd || !creditCents || incomplete) {
    return { orderNumber, reason: "We need to check your coverage and upgrade options manually." };
  }
  return { tier, orderNumber, updatesEnd, updatesEnded: updatesEnd.getTime() <= now, creditCents };
}

export function upgradeEstimates(licence: Licence, products: readonly Product[]) {
  const index = tiers.findIndex((tier) => tier.slug === licence.tier.slug);
  if (index < 0) return [];
  return tiers.slice(index + 1).flatMap((target) => {
    const matches = products.filter((product) => product?.slug === target.slug || product?.sku === target.sku);
    const [product] = matches;
    if (matches.length !== 1 || product.slug !== target.slug || product.sku !== target.sku ||
        product.currency !== "USD" || product.availability === "preorder" || !isPurchasable(product)) return [];
    const difference = cents(product.price) - licence.creditCents;
    return difference > 0 ? [{ name: target.name, price: product.price, difference: difference / 100 }] : [];
  });
}
