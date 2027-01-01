import type { HostedCheckoutResponse } from "@three-acts/sdk/commerce";
import { formatMoney, formatPrice } from "../../lib/format";
import { Button } from "../ui/button";
import { isCollected } from "./checkout-details";
import { paymentStatusPath } from "./payment-attempt";
import { localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";

type Payment = HostedCheckoutResponse["payment"];
type Row = { label: string; amount: number };

export function HostedReceipt({ payment }: { payment: Payment }) {
  const { receipt, refund, orderNumber } = payment;
  const purchase = receipt ?? refund;
  if (payment.status !== "paid" || !orderNumber) return null;
  const retry = receipt === null ? (
    <p className="text-body text-ink">
      {text.receipt.loadFailed}{" "}
      <a className="link-text font-medium" href={localPath(paymentStatusPath(payment.attemptId))}>
        {text.receipt.checkAgain}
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
    totals.push({ label: common.totals.subtotal, amount: receipt.subtotal });
    if (receipt.discountTotal) totals.push({ label: common.totals.discount, amount: -receipt.discountTotal });
    if (receipt.taxTotal) totals.push({ label: common.totals.tax, amount: receipt.taxTotal });
    if (receipt.shippingTotal) totals.push({ label: common.totals.shipping, amount: receipt.shippingTotal });
  }
  if (refund) {
    totals.push({ label: text.receipt.originalPayment, amount: total }, { label: text.receipt.amountReturned, amount: refund.refundedTotal });
  }
  const balance = { label: refund ? text.receipt.netPaid : text.receipt.totalPaid, amount: total - (refund?.refundedTotal ?? 0) };
  const heading = refund ? (balance.amount === 0 ? common.status.refunded : common.status.partiallyRefunded) : text.receipt.title;
  const file = [
    fill(text.order, { number: orderNumber }), `${heading} (${currency})`, "",
    ...lines.map(({ label, amount }) => `${label}  ${formatPrice(amount, currency)}`),
    ...[...totals, balance].map(({ label, amount }) => `${label}  ${money(amount)}`),
    ...(receipt && isCollected(receipt) ? ["", `${common.collection}. ${text.collectionNote}`] : [])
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
              <span className="shrink-0 tabular-nums">{formatPrice(amount, currency)}</span>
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
      {receipt && isCollected(receipt) && <p className="border-t border-line pt-md"><span className="font-medium">{common.collection}.</span> {text.collectionNote}</p>}
      {retry}
      {receipt && (
        <Button.Link
          className="self-start" size="sm" variant="secondary"
          download={fill(text.receipt.fileName, { number: orderNumber })} href={`data:text/plain;charset=utf-8,${encodeURIComponent(file)}`}
        >
          {text.receipt.save}
        </Button.Link>
      )}
    </section>
  );
}
