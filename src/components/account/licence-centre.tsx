import { useEffect, useRef, useState } from "react";
import { shopApiPaths, type Order, type Product } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { localPath, siteLanguage } from "../../lib/locale";
import { apiFetch } from "../../lib/public-api-client";
import { fill, rich } from "../../lib/text";
import { site } from "../../site";
import accountText from "../../text/account.json";
import { Button } from "../ui/button";
import { sampleLicence, upgradeEstimates, type Licence } from "./licence";

const text = accountText.licence;
const link = "link-text";

function requestEmail(orderNumber: string, request: string) {
  const subject = encodeURIComponent(text.emailSubject);
  const body = encodeURIComponent(`${fill(text.order, { orderNumber })}\r\n\r\n${request}`);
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
        {prices === "idle" ? text.estimate : prices === "error" ? text.retryPrices : text.refreshPrices}
      </Button.Root>
      <div role="status" className="mt-sm text-small empty:mt-0">
        {prices === "loading" && text.checkingPrices}
        {prices === "error" && text.pricesError}
        {Array.isArray(prices) && (estimates.length ? (
          <>
            <p>{fill(text.credit, { credit })}</p>
            <ul className="mt-md flex flex-col gap-md">
              {estimates.map(({ name, price, difference }) => {
                const amount = formatMoney(difference, "USD");
                const message = fill(text.upgradeEmail, { currentTier: licence.tier.name, newTier: name, credit, difference: amount });
                return (
                  <li key={name} className="flex flex-col gap-2xs border-t border-line pt-sm">
                    <div className="flex flex-wrap justify-between gap-xs text-body font-medium">
                      <span>{name}</span>
                      <span>{fill(text.difference, { amount })}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-xs">
                      <span>{fill(text.listPrice, { price: formatMoney(price, "USD") })}</span>
                      <a className={link} href={requestEmail(licence.orderNumber, message)}>{fill(text.upgradeLink, { tier: name })}</a>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        ) : text.noPrices)}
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
    <section aria-label={text.label} className="flex flex-col gap-md rounded-card border border-line-strong bg-surface p-lg text-body text-ink">
      <header className="flex flex-wrap items-baseline justify-between gap-xs">
        <h3 className="text-lede font-medium">{"tier" in licence ? fill(text.title, { tier: licence.tier.name }) : text.helpTitle}</h3>
        {orderNumber && <span className="text-small wrap-anywhere">{fill(text.order, { orderNumber })}</span>}
      </header>
      {"reason" in licence ? (
        <p>{licence.reason}</p>
      ) : (
        <>
          <div className="flex flex-col gap-xs">
            <p>{licence.tier.scope} {text.noRenewal}</p>
            <p className="flex flex-wrap items-baseline gap-x-md gap-y-2xs">
              <span>
                {rich(licence.updatesEnded ? text.updatesEnded : text.updatesUntil, {
                  date: () => (
                    <time className="font-medium" dateTime={licence.updatesEnd.toISOString()}>
                      {licence.updatesEnd.toLocaleDateString(siteLanguage || "en-GB", { dateStyle: "long", timeZone: "UTC" })}
                    </time>
                  )
                })}
              </span>
              <a className={link} href={requestEmail(licence.orderNumber, text.renewalEmail)}>{text.renewalLink}</a>
            </p>
            {licence.tier.slug === "unlimited-license" && <p>{text.prioritySupport}</p>}
          </div>
          {licence.tier.slug !== "unlimited-license" && <UpgradeOptions key={licence.orderNumber} licence={licence} />}
        </>
      )}
      <p className="text-small">
        {rich(orderNumber ? text.helpWithNumber : text.helpWithDetails, {
          link: (words) => <a className={link} href={localPath("/contact")}>{words}</a>
        })}
      </p>
    </section>
  );
}
