import type { Address, Details } from "./checkout-details";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export type FormErrors = Record<string, string>;

export function checkoutLabels(delivery: boolean): Record<string, string> {
  return {
    "customer.name": "Full name",
    "customer.email": "Email",
    "shipping.name": delivery ? "Recipient name" : "Billing name",
    "shipping.address": delivery ? "Delivery address" : "Address",
    "shipping.city": delivery ? "Delivery city" : "City",
    "shipping.postalCode": delivery ? "Delivery postal code" : "Postal code",
    "shipping.country": delivery ? "Delivery country" : "Country",
    "billing.name": "Billing name",
    "billing.address": "Billing address",
    "billing.city": "Billing city",
    "billing.postalCode": "Billing postal code",
    "billing.country": "Billing country",
    paymentMethod: "Payment method"
  };
}

export function validateDetails(details: Details, delivery: boolean): FormErrors {
  const errors: FormErrors = {};
  if (!details.name.trim()) errors["customer.name"] = "Enter your full name.";
  if (!details.email.trim()) errors["customer.email"] = "Enter your email address.";
  else if (!EMAIL_PATTERN.test(details.email.trim())) errors["customer.email"] = "Enter a valid email address.";

  function validateAddress(value: Address, prefix: "billing" | "shipping") {
    if (!value.name.trim()) errors[`${prefix}.name`] = delivery && prefix === "shipping"
      ? "Enter the recipient’s name." : "Enter a billing name.";
    if (!value.address.trim()) errors[`${prefix}.address`] = "Enter a street address.";
    if (!value.city.trim()) errors[`${prefix}.city`] = "Enter a city.";
    if (!value.postalCode.trim()) errors[`${prefix}.postalCode`] = "Enter a postal code.";
    if (!value.country) errors[`${prefix}.country`] = "Choose a country.";
  }

  validateAddress(details.shipping, "shipping");
  if (details.separate) validateAddress(details.billing, "billing");
  return errors;
}

/** Keep dotted validation keys aligned with the API. Link only to editable controls. */
export function checkoutErrorField(message: string, details: Details, signedIn: boolean) {
  const field = message.split(" ", 1)[0];
  if (!Object.hasOwn(checkoutLabels(false), field) || (field === "customer.email" && signedIn)) return;
  return details.separate ? field : field.replace(/^billing\./, "shipping.");
}
