import { useEffect, useRef, useState } from "react";
import { shopApiPaths, type Order, type Product } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { apiFetch } from "../../lib/public-api-client";
import { site } from "../../site";
import { Button } from "../ui/button";
import { sampleLicence, upgradeEstimates, type Licence } from "./licence";

const link = "focus-ring w-fit underline underline-offset-sm hover:no-underline";

function requestEmail(orderNumber: string, request: string) {
  const subject = encodeURIComponent("Licence enquiry");
  const body = encodeURIComponent(`Order ${orderNumber}\r\n\r\n${request}`);
  return `mailto:${site.email}?subject=${subject}&body=${body}`;
}

function UpgradeOptions({ licence }: { licence: Licence }) {
  const [prices, setPrices] = useState<"idle" | "loading" | "error" | Product[]>("idle");
  const current = useRef<AbortController | null>(null);
  useEffect(() => () => current.current?.abort(), []);

  async function checkPrices() {
    if (current.current) return;
    const request = new AbortController();
    current.current = request;
    setPrices("loading");
    try {
      const { products } = await apiFetch<{ products: Product[] }>(shopApiPaths.products(), { signal: request.signal });
      if (!request.signal.aborted) setPrices(Array.isArray(products) ? products : "error");
    } catch {
      if (!request.signal.aborted) setPrices("error");
    } finally {
      current.current = null;
    }
  }

  const credit = formatMoney(licence.creditCents / 100, "USD");
  const estimates = Array.isArray(prices) ? upgradeEstimates(licence, prices) : [];
  return (
    <div className="border-t border-line pt-md">
      <Button.Root
        type="button"
        size="sm"
        variant="secondary"
        onClick={checkPrices}
        aria-disabled={prices === "loading"}
      >
        {prices === "idle" ? "Estimate an upgrade" : prices === "error" ? "Retry prices" : "Refresh prices"}
      </Button.Root>
      <div role="status" className="mt-sm text-small empty:mt-0">
        {prices === "loading" && "Checking upgrade prices…"}
        {prices === "error" && "We couldn’t check upgrade prices. Try again or contact support."}
        {Array.isArray(prices) && (estimates.length ? (
          <>
            <p>Estimated credit of {credit} based on what you paid. Email support to confirm eligibility and price.</p>
            <ul className="mt-md flex flex-col gap-md">
              {estimates.map(({ name, price, difference }) => {
                const amount = formatMoney(difference, "USD");
                const message = `Can I upgrade my ${licence.tier.name} licence to ${name}? Please confirm the estimated ${credit} credit and ${amount} difference.`;
                return (
                  <li key={name} className="flex flex-col gap-2xs border-t border-line pt-sm">
                    <div className="flex flex-wrap justify-between gap-xs text-body font-medium">
                      <span>{name}</span>
                      <span>{amount} estimated</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-xs">
                      <span>List price {formatMoney(price, "USD")}</span>
                      <a className={link} href={requestEmail(licence.orderNumber, message)}>Request {name} upgrade</a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : "No upgrade prices are available.")}
      </div>
    </div>
  );
}

/** Read-only sample for the signed-in shopper's Orders panel. */
export function LicenceCentre({ orders }: { orders: Order[] }) {
  const licence = sampleLicence(orders);
  if (!licence) return null;
  const { orderNumber } = licence;
  return (
    <section aria-label="Licence" className="flex flex-col gap-md rounded-card border border-line-strong bg-surface p-lg text-body text-ink">
      <header className="flex flex-wrap items-baseline justify-between gap-xs">
        <h3 className="text-lede font-medium">{"tier" in licence ? `${licence.tier.name} licence` : "Licence help"}</h3>
        {orderNumber && <span className="text-small wrap-anywhere">Order {orderNumber}</span>}
      </header>
      {"reason" in licence ? (
        <p>{licence.reason}</p>
      ) : (
        <>
          <div className="flex flex-col gap-xs">
            <p>{licence.tier.scope}. No renewal needed for continued use.</p>
            <p className="flex flex-wrap items-baseline gap-x-md gap-y-2xs">
              <span>
                {licence.updatesEnded ? "Included updates ended" : "Updates until"}{" "}
                <time className="font-medium" dateTime={licence.updatesEnd.toISOString()}>
                  {licence.updatesEnd.toLocaleDateString("en-GB", { dateStyle: "long", timeZone: "UTC" })}
                </time>
              </span>
              <a className={link} href={requestEmail(licence.orderNumber, "How can I renew updates for this licence?")}>Ask about renewal</a>
            </p>
            {licence.tier.name === "Unlimited" && <p>Includes one year of priority support.</p>}
          </div>
          {licence.tier.name !== "Unlimited" && <UpgradeOptions key={licence.orderNumber} licence={licence} />}
        </>
      )}
      <p className="text-small">
        <a className={link} href="/contact">Contact support</a> with your order {orderNumber ? "number" : "details"} for help.
      </p>
    </section>
  );
}
