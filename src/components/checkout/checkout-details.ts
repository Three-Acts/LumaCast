import type { CheckoutRequest, Customer } from "@three-acts/sdk/commerce";
import { countryChoice } from "./countries";

export type Address = NonNullable<CheckoutRequest["billing"]>;
export type Draft = {
  name?: string;
  email?: string;
  phone?: string;
  shipping?: Partial<Address>;
  billing?: Partial<Address>;
  separateBilling?: boolean;
  marketingOptIn?: boolean;
};

type Destination = { defaultCountry: string; chosenCountry?: string; delivery: boolean };

/** An explicit edit, including clearing a field, always wins over a late profile. */
export function checkoutDetails(draft: Draft, destination: Destination, profile?: Customer, accountEmail?: string) {
  const name = draft.name ?? profile?.name ?? "";
  const email = accountEmail ?? draft.email ?? "";
  const phone = draft.phone ?? profile?.phone ?? "";
  const country = profile?.country ? countryChoice(profile.country) ?? "" : destination.defaultCountry;
  const billing = {
    name: draft.billing?.name ?? name,
    address: draft.billing?.address ?? profile?.address ?? "",
    city: draft.billing?.city ?? profile?.city ?? "",
    postalCode: draft.billing?.postalCode ?? profile?.postalCode ?? "",
    country: draft.billing?.country ?? (destination.delivery ? undefined : destination.chosenCountry) ?? country
  };
  const shipping = destination.delivery ? {
    name: draft.shipping?.name ?? "",
    address: draft.shipping?.address ?? "",
    city: draft.shipping?.city ?? "",
    postalCode: draft.shipping?.postalCode ?? "",
    country: draft.shipping?.country ?? destination.chosenCountry ?? country
  } : billing;
  const separate = destination.delivery && Boolean(draft.separateBilling);
  return {
    name, email, phone, shipping, billing: separate ? billing : shipping, separate,
    marketingOptIn: draft.marketingOptIn ?? profile?.marketingOptIn ?? false
  };
}

export type Details = ReturnType<typeof checkoutDetails>;

function trimAddress(value: Address): Address {
  return {
    name: value.name.trim(), address: value.address.trim(), city: value.city.trim(),
    postalCode: value.postalCode.trim(), country: value.country
  };
}

/** The pinned SDK release is older than `collection`, so its types don't have it yet. */
export const isCollected = (order: object & { collection?: true }): boolean => order.collection === true;

/** Without delivery, for a collected or digital order, the only address is the billing one. */
export function checkoutContact(details: Details, delivery: boolean, preference?: boolean, collecting = false) {
  const { name, email, phone, shipping, billing } = details;
  return {
    customer: { name: name.trim(), email: email.trim(), ...(phone.trim() ? { phone: phone.trim() } : {}) },
    shipping: { ...trimAddress(shipping), method: collecting ? "collection" as const : "domestic" as const },
    ...(delivery ? { billing: trimAddress(billing) } : {}),
    ...(preference !== undefined ? { marketingOptInChanged: true, marketingOptIn: preference } : {})
  };
}
