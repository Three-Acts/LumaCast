import { useEffect, useState } from "react";
import type { Draft } from "./checkout-details";
import { countryChoice } from "./countries";
import { discardGuestRetry, guestRetryExpiry, takeGuestRetry } from "./guest-retry";
import { Notice } from "../ui/notice";

function retryState() {
  const expires = guestRetryExpiry();
  return expires && expires <= Date.now() ? "expired" : expires;
}

export function GuestRetryNotice({ delivery, restore }: { delivery: boolean; restore: (draft: Draft) => void }) {
  const [state, setState] = useState<ReturnType<typeof retryState> | "restored">(retryState);
  useEffect(() => {
    const refresh = () => setState(retryState());
    const timer = typeof state === "number" ? setTimeout(refresh, Math.max(0, state - Date.now())) : undefined;
    window.addEventListener("pageshow", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pageshow", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [state]);

  function dismiss() {
    discardGuestRetry();
    setState(undefined);
    document.getElementById("customer.name")?.focus();
  }

  function reuse() {
    const details = takeGuestRetry();
    if (!details) return setState("expired");
    const { name, email, billing } = details;
    restore({ name, email, billing: { ...billing, country: countryChoice(billing.country) ?? "" }, separateBilling: delivery });
    setState("restored");
    document.getElementById(delivery ? "shipping.name" : "customer.name")?.focus();
  }

  if (!state) return null;
  if (state === "restored") return <Notice.Root tone="success">Name, email and billing address restored.</Notice.Root>;
  return (
    <Notice.Root title={state === "expired" ? "Saved details expired" : "Try again with your saved details"}>
      {state === "expired" ? (
        <p>For your privacy, details are kept for only 15 minutes. Please enter them again.</p>
      ) : (
        <p>Reuse your name, email and billing address.{delivery && " Enter the delivery details again to confirm the recipient."}</p>
      )}
      <div className="mt-xs flex flex-wrap gap-md">
        {state !== "expired" && (
          <button type="button" onClick={reuse} className="focus-ring font-medium underline underline-offset-sm">
            Reuse my details for this retry
          </button>
        )}
        <button type="button" onClick={dismiss} className="focus-ring font-medium underline underline-offset-sm">
          {state === "expired" ? "Enter details" : "Discard saved details"}
        </button>
      </div>
    </Notice.Root>
  );
}
