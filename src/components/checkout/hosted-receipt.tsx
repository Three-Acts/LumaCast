import type { HostedCheckoutResponse } from "@three-acts/sdk/commerce";
import { formatMoney } from "../../lib/format";
import { Button } from "../ui/button";
import { paymentStatusPath } from "./payment-attempt";

type Payment = HostedCheckoutResponse["payment"];
type Row = { label: string; amount: number };

export function HostedReceipt({ payment }: { payment: Payment }) {
  const { receipt, refund, orderNumber } = payment;
  const purchase = receipt ?? refund;
  if (payment.status !== "paid" || !orderNumber) return null;
  const retry = receipt === null ? (
    <p className="text-body text-ink">
      We couldn’t load the itemised receipt.{" "}
      <a className="focus-ring font-medium underline underline-offset-sm" href={paymentStatusPath(payment.attemptId)}>
        Check receipt again
      </a>
    </p>
  ) : null;
  if (!purchase) return retry;

  const { total, currency } = purchase;
  const money = (amount: number) => formatMoney(amount, currency);
  const lines = receipt?.items.map(({ title, quantity, lineTotal }) => ({
    label: `${title.replace(/\s+/g, " ")} × ${quantity}`, amount: lineTotal
  })) ?? [];
  const totals: Row[] = [];
  if (receipt) {
    totals.push({ label: "Subtotal", amount: receipt.subtotal });
    if (receipt.discountTotal) totals.push({ label: "Discount", amount: -receipt.discountTotal });
    if (receipt.taxTotal) totals.push({ label: "Tax", amount: receipt.taxTotal });
    if (receipt.shippingTotal) totals.push({ label: "Shipping", amount: receipt.shippingTotal });
  }
  if (refund) {
    totals.push({ label: "Original payment", amount: total }, { label: "Amount returned", amount: refund.refundedTotal });
  }
  const balance = { label: refund ? "Net paid" : "Total paid", amount: total - (refund?.refundedTotal ?? 0) };
  const heading = refund ? (balance.amount === 0 ? "Refunded" : "Partially refunded") : "Receipt";
  const text = [
    `Order ${orderNumber}`, `${heading} (${currency})`, "",
    ...[...lines, ...totals, balance].map(({ label, amount }) => `${label}  ${money(amount)}`)
  ].join("\n");

  return (
    <section className="flex flex-col gap-md rounded-card border border-line-strong bg-surface p-lg text-body text-ink">
      <div className="flex flex-wrap items-baseline justify-between gap-xs">
        <h2 className="text-h3 font-medium tracking-ui">{heading}</h2>
        <span className="text-small">{currency}</span>
      </div>
      {lines.length > 0 && (
        <ul className="flex flex-col gap-xs">
          {lines.map(({ label, amount }, index) => (
            <li key={index} className="flex items-baseline justify-between gap-sm">
              <span className="min-w-0 wrap-anywhere">{label}</span>
              <span className="shrink-0 tabular-nums">{money(amount)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="flex flex-col gap-xs border-t border-line pt-md">
        {totals.map(({ label, amount }) => (
          <div key={label} className="flex flex-wrap justify-between gap-xs">
            <dt>{label}</dt>
            <dd className="tabular-nums">{money(amount)}</dd>
          </div>
        ))}
        <div className="mt-xs flex flex-wrap justify-between gap-xs border-t border-line-strong pt-md font-medium">
          <dt>{balance.label}</dt>
          <dd className="tabular-nums">{money(balance.amount)}</dd>
        </div>
      </dl>
      {retry}
      {receipt && (
        <Button.Link
          className="self-start" size="sm" variant="secondary"
          download={`receipt-${orderNumber}.txt`} href={`data:text/plain;charset=utf-8,${encodeURIComponent(text)}`}
        >
          Save receipt
        </Button.Link>
      )}
    </section>
  );
}
