import { siteLocale } from "../../lib/format";
import { fill } from "../../lib/text";
import { estimate } from "../../text/common.json";

/** The sample shop's billing destinations. Keep these in sync with its published FAQ and seed. */
const codes = [
  "AU", "BW", "BR", "CA", "SZ", "FR", "DE", "IN", "IE", "JP", "KE", "LS",
  "MZ", "NA", "NL", "NZ", "PT", "SG", "ZA", "SE", "GB", "US", "ZW"
];

function namedIn(language: string) {
  const names = new Intl.DisplayNames(language, { type: "region" });
  return codes.map((code) => ({ code, name: names.of(code) ?? code }));
}

/** In the page's language, by name. */
export const SHIPPING_COUNTRIES: readonly { code: string; name: string }[] =
  namedIn(siteLocale).sort((a, b) => a.name.localeCompare(b.name, siteLocale));

// Older profiles used a free-text country field, in English.
const englishCountries = namedIn("en");

export function countryChoice(value?: string | null): string | undefined {
  const code = value?.trim().toUpperCase();
  return englishCountries.find((country) => country.code === code || country.name.toUpperCase() === code)?.code;
}

export function estimateLabel(code: string): string {
  const country = SHIPPING_COUNTRIES.find((entry) => entry.code === code);
  return country ? fill(estimate.country, { country: country.name }) : estimate.needsCountry;
}
