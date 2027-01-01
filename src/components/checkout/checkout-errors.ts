import common from "../../text/common.json";
import text from "../../text/checkout.json";
import type { Address, Details } from "./checkout-details";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export type FormErrors = Record<string, string>;

const labels = { ...common.fields, ...text.fields, deliveryAddress: common.deliveryAddress, billingAddress: common.billingAddress };

/** What each field is called in `labels` and in `text.rejected`. */
function fieldNames(delivery: boolean): Record<string, keyof typeof text.rejected> {
  return {
    "customer.name": "fullName",
    "customer.email": "email",
    "shipping.name": delivery ? "recipientName" : "billingName",
    "shipping.address": delivery ? "deliveryAddress" : "address",
    "shipping.city": delivery ? "deliveryCity" : "city",
    "shipping.postalCode": delivery ? "deliveryPostalCode" : "postalCode",
    "shipping.country": delivery ? "deliveryCountry" : "country",
    "billing.name": "billingName",
    "billing.address": "billingAddress",
    "billing.city": "billingCity",
    "billing.postalCode": "billingPostalCode",
    "billing.country": "billingCountry",
    paymentMethod: "paymentMethod"
  };
}

export function checkoutLabels(delivery: boolean): Record<string, string> {
  return Object.fromEntries(Object.entries(fieldNames(delivery)).map(([field, name]) => [field, labels[name]]));
}

/** For a field that only the API turned down. */
export function rejectedField(field: string, delivery: boolean): string {
  return text.rejected[fieldNames(delivery)[field]];
}

export function validateDetails(details: Details, delivery: boolean): FormErrors {
  const errors: FormErrors = {};
  if (!details.name.trim()) errors["customer.name"] = text.missing.fullName;
  if (!details.email.trim()) errors["customer.email"] = text.missing.email;
  else if (!EMAIL_PATTERN.test(details.email.trim())) errors["customer.email"] = text.missing.validEmail;

  function validateAddress(value: Address, prefix: "billing" | "shipping") {
    if (!value.name.trim()) errors[`${prefix}.name`] = delivery && prefix === "shipping"
      ? text.missing.recipientName : text.missing.billingName;
    if (!value.address.trim()) errors[`${prefix}.address`] = text.missing.address;
    if (!value.city.trim()) errors[`${prefix}.city`] = text.missing.city;
    if (!value.postalCode.trim()) errors[`${prefix}.postalCode`] = text.missing.postalCode;
    if (!value.country) errors[`${prefix}.country`] = text.missing.country;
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
