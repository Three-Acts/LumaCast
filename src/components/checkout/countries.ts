/** The sample shop's billing destinations. Keep these in sync with its published FAQ and seed. */
export const SHIPPING_COUNTRIES: readonly { code: string; name: string }[] = [
  { code: "AU", name: "Australia" },
  { code: "BW", name: "Botswana" },
  { code: "BR", name: "Brazil" },
  { code: "CA", name: "Canada" },
  { code: "SZ", name: "Eswatini" },
  { code: "FR", name: "France" },
  { code: "DE", name: "Germany" },
  { code: "IN", name: "India" },
  { code: "IE", name: "Ireland" },
  { code: "JP", name: "Japan" },
  { code: "KE", name: "Kenya" },
  { code: "LS", name: "Lesotho" },
  { code: "MZ", name: "Mozambique" },
  { code: "NA", name: "Namibia" },
  { code: "NL", name: "Netherlands" },
  { code: "NZ", name: "New Zealand" },
  { code: "PT", name: "Portugal" },
  { code: "SG", name: "Singapore" },
  { code: "ZA", name: "South Africa" },
  { code: "SE", name: "Sweden" },
  { code: "GB", name: "United Kingdom" },
  { code: "US", name: "United States" },
  { code: "ZW", name: "Zimbabwe" }
];

export function countryChoice(value?: string | null): string | undefined {
  const code = value?.trim().toUpperCase();
  // Older profiles used a free-text country field.
  return SHIPPING_COUNTRIES.find((country) => country.code === code || country.name.toUpperCase() === code)?.code;
}

export function estimateLabel(code: string): string {
  const country = SHIPPING_COUNTRIES.find((entry) => entry.code === code);
  return country ? `Estimated for ${country.name}` : "Choose a country to see your estimate.";
}
