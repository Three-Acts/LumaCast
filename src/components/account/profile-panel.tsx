import { useState, type SubmitEvent } from "react";
import type { UpdateAccountRequest } from "@three-acts/sdk/auth";
import type { Customer } from "@three-acts/sdk/commerce";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import accountText from "../../text/account.json";
import common from "../../text/common.json";
import { countryChoice, SHIPPING_COUNTRIES } from "../checkout/countries";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Notice } from "../ui/notice";

const text = accountText.profile;

type ProfileFormState = {
  name: string;
  phone: string;
  address: string;
  city: string;
  postalCode: string;
  country: string;
  marketingOptIn: boolean;
};

const EMPTY_FORM: ProfileFormState = {
  name: "",
  phone: "",
  address: "",
  city: "",
  postalCode: "",
  country: "",
  marketingOptIn: false
};

function toFormState(customer: Customer): ProfileFormState {
  return {
    name: customer.name,
    phone: customer.phone,
    address: customer.address,
    city: customer.city,
    postalCode: customer.postalCode,
    country: countryChoice(customer.country) ?? customer.country,
    marketingOptIn: customer.marketingOptIn
  };
}

function describeError(error: unknown): string {
  if (error instanceof Error) return error.message;
  return text.saveError;
}

type ProfilePanelProps = {
  /** The account's email — shown read-only; changing it isn't part of `UpdateAccountRequest`. */
  email: string;
  /** `null` while the record is still loading. */
  customer: Customer | null;
  onSave: (input: UpdateAccountRequest) => Promise<void>;
};

/** Overlay user edits on the latest account response. An old Profile tab
 * saving a phone number must never submit its stale email preference. */
export function ProfilePanel({ email, customer, onSave }: ProfilePanelProps) {
  const [edits, setEdits] = useState<UpdateAccountRequest>({});
  const [saving, setSaving] = useState<UpdateAccountRequest | null>(null);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const form = { ...(customer ? toFormState(customer) : EMPTY_FORM), ...saving, ...edits };
  const hasEdits = Object.keys(edits).length > 0;

  function update<K extends keyof ProfileFormState>(key: K, value: ProfileFormState[K]) {
    setEdits((previous) => ({ ...previous, [key]: value }));
    setError(null);
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !hasEdits) return;
    // Keep edits made during a slow save separate from the submitted ones.
    setSaving(edits);
    setEdits({});
    setSaved(false);
    setError(null);

    try {
      await onSave(edits);
      setSaved(true);
    } catch (caught) {
      setEdits((current) => ({ ...edits, ...current }));
      setError(describeError(caught));
    } finally {
      setSaving(null);
    }
  }

  return (
    <div className="border border-line-strong rounded-card bg-surface p-xl desktop:p-2xl">
      {!customer ? (
        <p className="text-body text-ink">{text.loading}</p>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="flex max-w-narrow flex-col gap-xl">
          <div className="flex flex-col gap-lg">
            <Field.Root label={common.fields.email} hint={text.emailHint}>
              <Field.Input type="email" value={email} readOnly aria-readonly="true" className="cursor-not-allowed opacity-disabled" />
            </Field.Root>
            <Field.Root label={common.fields.fullName} required>
              <Field.Input
                name="name"
                autoComplete="name"
                required
                value={form.name}
                onChange={(event) => update("name", event.target.value)}
              />
            </Field.Root>
            <Field.Root label={common.fields.phone}>
              <Field.Input
                type="tel"
                name="phone"
                autoComplete="tel"
                value={form.phone}
                onChange={(event) => update("phone", event.target.value)}
              />
            </Field.Root>
          </div>

          <div className="flex flex-col gap-lg border-t border-line pt-xl">
            <h2 className="text-h3 font-medium text-ink">{common.billingAddress}</h2>
            <Field.Root label={common.fields.address}>
              <Field.Textarea
                name="address"
                autoComplete="street-address"
                rows={2}
                value={form.address}
                onChange={(event) => update("address", event.target.value)}
              />
            </Field.Root>
            <div className="grid gap-lg min-portrait:grid-cols-1 min-landscape:grid-cols-2">
              <Field.Root label={common.fields.city}>
                <Field.Input
                  name="city"
                  autoComplete="address-level2"
                  value={form.city}
                  onChange={(event) => update("city", event.target.value)}
                />
              </Field.Root>
              <Field.Root label={common.fields.postalCode}>
                <Field.Input
                  name="postal-code"
                  autoComplete="postal-code"
                  value={form.postalCode}
                  onChange={(event) => update("postalCode", event.target.value)}
                />
              </Field.Root>
            </div>
            <Field.Root label={common.fields.country}>
              <Field.Select
                name="country"
                autoComplete="country"
                value={form.country}
                onChange={(event) => update("country", event.target.value)}
              >
                <option value="">{text.chooseCountry}</option>
                {form.country && !countryChoice(form.country) && (
                  <option value={form.country} disabled>{fill(text.unavailableCountry, { country: form.country })}</option>
                )}
                {SHIPPING_COUNTRIES.map(({ code, name }) => (
                  <option key={code} value={code}>{name}</option>
                ))}
              </Field.Select>
            </Field.Root>
          </div>

          <Field.Checkbox
            label={common.emailPreference}
            checked={form.marketingOptIn}
            onChange={(event) => update("marketingOptIn", event.target.checked)}
          />

          {error && <Notice.Root tone="error">{platformMessage(error)}</Notice.Root>}
          {saved && !hasEdits && <Notice.Root tone="success">{text.saved}</Notice.Root>}

          <Button.Root type="submit" loading={saving !== null} disabled={!hasEdits} focusableWhenDisabled className="w-fit">
            {text.save}
          </Button.Root>
        </form>
      )}
    </div>
  );
}

export default ProfilePanel;
