import { useEffect, useRef, useState } from "react";
import { useAuth } from "@three-acts/sdk/auth/react";
import { useCart } from "@three-acts/sdk/commerce/react";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { usePreviousPayment } from "./use-previous-payment";
import { localPath } from "../../lib/locale";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/order.json";

export type PendingBinding = { attemptId: string; orderNumber?: string; retry: () => Promise<void> };

export function PaymentBindingRecovery({ binding }: { binding: PendingBinding }) {
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const notice = useRef<HTMLDivElement>(null);
  useEffect(() => { notice.current?.focus(); }, []);
  async function retry() {
    if (saving) return;
    setSaving(true);
    setFailed(false);
    try {
      await binding.retry();
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="focus-ring" ref={notice} tabIndex={-1}>
      <Notice.Root title={text.saveReference.title}>
        {binding.orderNumber && <p className="wrap-anywhere font-medium">{fill(text.saveReference.confirmed, { number: binding.orderNumber })}</p>}
        <p>{text.saveReference.note}</p>
        <p className="mt-xs">{common.paymentReference} <span className="block select-all wrap-anywhere font-mono text-small">{binding.attemptId}</span></p>
        {failed && <p className="mt-xs">{text.saveReference.failed}</p>}
        <div className="mt-sm flex flex-wrap items-center gap-md">
          <Button.Root type="button" loading={saving} onClick={retry}>{text.saveReference.retry}</Button.Root>
          <a className="link-text font-medium" href={localPath("/contact#order-help")} target="_blank" rel="noopener">{common.actions.contactSupport}</a>
        </div>
      </Notice.Root>
    </div>
  );
}

export function PaymentUnavailable() {
  const { persistence } = useCart();
  return (
    <Notice.Root title={text.unavailable.title}>
      {persistence === "saved" ? text.unavailable.cartSaved : text.unavailable.cartNotSaved}{" "}
      <a href={localPath("/contact")} className="link-text font-medium">{text.unavailable.contact}</a>
    </Notice.Root>
  );
}

function CartPayment({ userId }: { userId?: string }) {
  return usePreviousPayment(userId, true, "cart");
}

function SessionCartPayment() {
  const { user, status } = useAuth();
  return status === "initializing" ? null : <CartPayment key={user?.id ?? "guest"} userId={user?.id} />;
}

export function PreviousCartPayment() {
  return import.meta.env.SITE_AUTH ? <SessionCartPayment /> : <CartPayment />;
}
