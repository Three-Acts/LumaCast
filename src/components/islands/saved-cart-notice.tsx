import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MAX_CART_LINES, type Cart, type SavedCartStatus } from "@three-acts/sdk/commerce";
import { cartStore, idleCart, reviewCart, savedCart } from "../../lib/cart";
import { cartReview } from "../../lib/cart-review";
import { authClient } from "../../lib/session";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";

type Review = Extract<SavedCartStatus, { preview: unknown }>;
type Conflict = Extract<SavedCartStatus, { latest: unknown }>;

function OversizedCart({ count }: { count: number }) {
  const [leaving, setLeaving] = useState(false);
  async function editDeviceCart() {
    if (savedCart?.getStatus().state !== "guest-limit") return;
    setLeaving(true);
    await authClient.signOut();
    if (!authClient.getSession()) window.location.assign("/cart");
    else setLeaving(false);
  }
  return (
    <>
      <p>This device’s cart has {count} different items. A cart can hold up to {MAX_CART_LINES}. All {count} items are still on this device.</p>
      <p>Keep the carts separate to use your saved cart now. To combine them later, sign out, remove items from this device’s cart and sign back in.</p>
      <div className="flex flex-col gap-sm min-landscape:flex-row">
        <Button.Root type="button" disabled={leaving} onClick={() => savedCart?.keepSeparate()}>Keep carts separate</Button.Root>
        <Button.Root type="button" variant="secondary" loading={leaving} onClick={editDeviceCart}>Sign out to edit device cart</Button.Root>
      </div>
    </>
  );
}

function Preview({ status, copy }: { status: Review; copy: NonNullable<ReturnType<typeof cartReview>> }) {
  const { preview, changed, state } = status;
  return (
    <>
      <p>{copy.introduction}</p>
      {changed && <Notice.Root>The items or available quantities changed. Check the new quantities before continuing.</Notice.Root>}
      <ul className="divide-y divide-line border-y border-line-strong">
        {preview.items.map(({ slug, title, saved, guest, combined, alreadyAdded }) => (
          <li key={slug} className="py-sm">
            <div className="flex items-baseline justify-between gap-sm">
              <span className="min-w-0 wrap-anywhere font-medium">{title}</span>
              <span className="shrink-0 tabular-nums">{copy.deviceOnly ? `Qty ${combined}` : `${combined} combined`}</span>
            </div>
            {!copy.deviceOnly && <p className="text-small">{saved} saved + {guest} on this device</p>}
            {alreadyAdded && <p className="text-small">Already combined. We won’t add these again.</p>}
            {!alreadyAdded && combined < saved + guest && <p className="text-small font-medium">
              {combined ? `Reduced from ${saved + guest} to ${combined}, the most you can order.` : "Unavailable. This item won’t be included."}
            </p>}
          </li>
        ))}
      </ul>
      {preview.discountCode && <p className="wrap-anywhere text-small">We’ll check {preview.discountCode} again at checkout.</p>}
      {!!preview.omittedCodes.length && <p className="wrap-anywhere text-small">Codes left out of the combined cart — {preview.omittedCodes.join(", ")}.</p>}
      {preview.blocked && <Notice.Root>{preview.blocked}</Notice.Root>}
      <p className="text-small">{copy.alternative}</p>
      <div className="flex flex-col gap-sm min-landscape:flex-row">
        {!preview.blocked && <Button.Root type="button" loading={state === "combining"} onClick={() => void savedCart?.combine()}>
          {copy.accept}
        </Button.Root>}
        <Button.Root type="button" variant={preview.blocked ? "primary" : "secondary"} disabled={state === "combining"} onClick={() => savedCart?.keepSeparate()}>
          {copy.decline}
        </Button.Root>
      </div>
    </>
  );
}

function Contents({ cart, title }: { cart: Cart; title: string }) {
  return (
    <section className="min-w-0 flex-1">
      <h3 className="mb-xs font-medium">{title}</h3>
      {!cart.lines.length && <p className="text-small">Empty cart</p>}
      {cart.lines.map(({ slug, quantity }) =>
        <p key={slug} className="wrap-anywhere text-small">{quantity} × {slug.replaceAll("-", " ")}</p>
      )}
      {cart.discountCode && <p className="mt-xs wrap-anywhere text-small">Code {cart.discountCode}</p>}
    </section>
  );
}

function Compare({ status }: { status: Conflict }) {
  const tooMany = status.proposed.cart.lines.length > MAX_CART_LINES;
  return (
    <>
      <p>This cart changed on another device. Choose which version to save.</p>
      <div className="flex flex-col gap-lg border-y border-line py-md min-portrait:flex-row">
        <Contents title="With my changes" cart={status.proposed.cart} />
        <Contents title="Saved cart" cart={status.latest.cart} />
      </div>
      {tooMany && <Notice.Root>These changes exceed the limit of {MAX_CART_LINES} different items.</Notice.Root>}
      <div className="flex flex-col gap-sm min-landscape:flex-row">
        {!tooMany && <Button.Root type="button" onClick={() => savedCart?.resolve(true)}>Keep my changes</Button.Root>}
        <Button.Root type="button" variant="secondary" onClick={() => savedCart?.resolve(false)}>Use saved cart</Button.Root>
      </div>
    </>
  );
}

export function SavedCartNotice() {
  const status = useSyncExternalStore(cartStore.subscribe, savedCart?.getStatus ?? idleCart, idleCart);
  const { state } = status;
  const copy = cartReview(status);
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const deferred = useRef(false);
  const prompt = state === "review" || state === "conflict" || state === "guest-limit";
  const dirty = state === "saving" || state === "conflict" || state === "save-error";

  useEffect(() => {
    const open = () => {
      deferred.current = false;
      dialog.current?.showModal();
      heading.current?.focus();
    };
    document.addEventListener("three-acts:review-cart", open);
    return () => document.removeEventListener("three-acts:review-cart", open);
  }, []);

  useEffect(() => {
    const modal = dialog.current;
    if (!modal) return;
    if (state === "ready") {
      deferred.current = false;
      return modal.close();
    }
    const decisionPage = /^\/account\/?$/.test(location.pathname) ||
      (state !== "guest-limit" && /^\/(?:cart|checkout)\/?$/.test(location.pathname));
    if (prompt && !modal.open && !deferred.current && (decisionPage || state === "conflict")) modal.showModal();
    // The submit button can disappear after a new preview or a transport error.
    // Put the new heading and notice back in view, including after a long review.
    if (modal.open && state !== "combining" && state !== "saving" && state !== "loading") {
      modal.scrollTop = 0;
      heading.current?.focus({ preventScroll: true });
    }
  }, [state, prompt]);

  useEffect(() => {
    if (!dirty) return;
    function warn(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const message = state === "save-error" ? "Your changes haven’t been saved to your account. Try again before leaving."
    : state === "cleanup-error" ? "The cart on this device changed or couldn’t be cleared. Check it before continuing."
    : state === "load-error" ? "We couldn’t check your saved cart. Your items are still safe."
    : state === "conflict" ? "Your cart changed on another device."
    : state === "guest-limit" ? `Your ${status.count} device items are separate. You’re using your saved cart.`
    : copy?.message;
  return (
    <>
      {state !== "ready" && state !== "loading" && state !== "saving" && (
        <div className="border-b border-line">
          <div className="mx-auto flex max-w-content flex-wrap items-center gap-x-lg gap-y-xs px-gutter py-sm text-small">
            <p role="status">{message}</p>
            <button ref={trigger} type="button" className="focus-ring font-medium underline underline-offset-sm" onClick={reviewCart}>
              {copy?.action ?? (prompt ? "Review carts" : "Check saved cart")}
            </button>
          </div>
        </div>
      )}
      <dialog ref={dialog} className="m-auto w-full max-w-measure rounded-card border border-line-strong bg-surface text-body text-ink"
        aria-labelledby="cart-choice-heading" onClose={() => {
          deferred.current = state !== "ready";
          if (document.activeElement === document.body) trigger.current?.focus();
        }}>
        <div className="flex flex-col gap-lg p-lg min-landscape:p-2xl">
          <div className="flex items-baseline justify-between gap-md">
            <h2 ref={heading} tabIndex={-1} id="cart-choice-heading" className="text-h3 font-medium tracking-ui outline-none">
              {copy?.title ?? (state === "conflict" ? "Compare carts" : "Your saved cart")}
            </h2>
            <button type="button" className="focus-ring min-h-control min-w-control text-small underline" onClick={() => dialog.current?.close()}>Close</button>
          </div>
          {copy && "preview" in status ? <Preview status={status} copy={copy} /> : state === "conflict" ? <Compare status={status} />
            : state === "guest-limit" ? <OversizedCart count={status.count} />
            : state === "loading" || state === "saving" ? <p role="status">Checking your cart…</p>
            : state !== "ready" && (
              <>
                <Notice.Root tone="error">{message}</Notice.Root>
                <Button.Root type="button" onClick={() => void savedCart?.retry()}>Try again</Button.Root>
              </>
            )}
        </div>
      </dialog>
    </>
  );
}

export default SavedCartNotice;
