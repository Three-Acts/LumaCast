import { useEffect, useRef, useState } from "react";
import { useAuth } from "@three-acts/sdk/auth/react";
import { useCart } from "@three-acts/sdk/commerce/react";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { usePreviousPayment } from "./use-previous-payment";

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
      <Notice.Root title="This browser couldn’t save your payment reference">
        {binding.orderNumber && <p className="wrap-anywhere font-medium">Order {binding.orderNumber} is confirmed.</p>}
        <p>Keep this tab open and allow session storage. Retrying saves this reference without starting another payment.</p>
        <p className="mt-xs">Payment reference <span className="block select-all wrap-anywhere font-mono text-small">{binding.attemptId}</span></p>
        {failed && <p className="mt-xs">Still unable to save. Contact support with this reference before paying again.</p>}
        <div className="mt-sm flex flex-wrap items-center gap-md">
          <Button.Root type="button" loading={saving} onClick={retry}>Retry saving reference</Button.Root>
          <a className="focus-ring font-medium underline underline-offset-sm" href="/contact#order-help" target="_blank" rel="noopener">Contact support</a>
        </div>
      </Notice.Root>
    </div>
  );
}

export function PaymentUnavailable() {
  const { persistence } = useCart();
  return (
    <Notice.Root title="Online payment is currently unavailable">
      {persistence === "saved" ? "Your cart is saved. " : "Please review your cart. "}
      <a href="/contact" className="focus-ring font-medium underline underline-offset-sm">Contact the store</a>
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
