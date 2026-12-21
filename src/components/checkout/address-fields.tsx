import type { Address } from "./checkout-details";
import type { FormErrors } from "./checkout-errors";
import { SHIPPING_COUNTRIES } from "./countries";
import { Field } from "../ui/field";

type Props = {
  delivery?: boolean;
  secondary?: boolean;
  address: Address;
  errors: FormErrors;
  onEdit: (change: Partial<Address>) => void;
};

export function AddressFields({ delivery, secondary, address, errors, onEdit }: Props) {
  const group = delivery ? "shipping" : "billing";
  function field(key: keyof Address, label: string) {
    const id = `${secondary ? "billing" : "shipping"}.${key}`;
    return { id, label, required: true, error: errors[id], announceError: false };
  }
  return (
    <fieldset className="flex min-w-0 flex-col gap-md border border-line-strong rounded-card bg-surface p-xl">
      <legend className="mb-2xs text-h3 font-medium tracking-ui text-ink">{delivery ? "Delivery address" : "Billing address"}</legend>
      {delivery && <p className="text-small text-ink">Delivery charges depend on the recipient’s country.</p>}
      <Field.Root {...field("name", delivery ? "Recipient name" : "Billing name")}>
        <Field.Input value={address.name} onChange={(event) => onEdit({ name: event.target.value })} autoComplete={`${group} name`} required />
      </Field.Root>
      <Field.Root {...field("address", "Address")}>
        <Field.Input value={address.address} onChange={(event) => onEdit({ address: event.target.value })} autoComplete={`${group} street-address`} required />
      </Field.Root>
      <div className="grid gap-md tablet:grid-cols-3">
        <Field.Root {...field("city", "City")}>
          <Field.Input value={address.city} onChange={(event) => onEdit({ city: event.target.value })} autoComplete={`${group} address-level2`} required />
        </Field.Root>
        <Field.Root {...field("postalCode", "Postal code")}>
          <Field.Input value={address.postalCode} onChange={(event) => onEdit({ postalCode: event.target.value })} autoComplete={`${group} postal-code`} required />
        </Field.Root>
        <Field.Root {...field("country", "Country")}>
          <Field.Select value={address.country} onChange={(event) => onEdit({ country: event.target.value })} autoComplete={`${group} country`} required>
            <option value="">Choose country</option>
            {SHIPPING_COUNTRIES.map((entry) => <option key={entry.code} value={entry.code}>{entry.name}</option>)}
          </Field.Select>
        </Field.Root>
      </div>
    </fieldset>
  );
}
