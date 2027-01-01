import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { MAX_CART_LINES, type Cart, type SavedCartStatus } from "@three-acts/sdk/commerce";
import { cartStore, idleCart, reviewCart, savedCart } from "../../lib/cart";
import { cartReview } from "../../lib/cart-review";
import { authClient } from "../../lib/session";
import { Button } from "../ui/button";
import { Notice } from "../ui/notice";
import { formatCount } from "../../lib/format";
import { localPath, pagePathname } from "../../lib/locale";
import { platformMessage } from "../../lib/platform-message";
import { fill } from "../../lib/text";
import common from "../../text/common.json";
import text from "../../text/saved-cart.json";

type Review = Extract<SavedCartStatus, { preview: unknown }>;
type Conflict = Extract<SavedCartStatus, { latest: unknown }>;

function OversizedCart({ count }: { count: number }) {
  const [leaving, setLeaving] = useState(false);
  async function editDeviceCart() {
    if (savedCart?.getStatus().state !== "guest-limit") return;
    setLeaving(true);
    await authClient.signOut();
    if (!authClient.getSession()) window.location.assign(localPath("/cart"));
    else setLeaving(false);
  }
  return (
    <>
      <p>{formatCount(text.oversized.items, count, { limit: MAX_CART_LINES })}</p>
      <p>{text.oversized.separate}</p>
      <div className="flex flex-col gap-sm min-landscape:flex-row">
        <Button.Root type="button" disabled={leaving} onClick={() => savedCart?.keepSeparate()}>{common.cart.keepSeparate}</Button.Root>
        <Button.Root type="button" variant="secondary" loading={leaving} onClick={editDeviceCart}>{text.oversized.signOut}</Button.Root>
      </div>
    </>
  );
}

function Preview({ status, copy }: { status: Review; copy: NonNullable<ReturnType<typeof cartReview>> }) {
  const { preview, changed, state } = status;
  return (
    <>
      <p>{copy.introduction}</p>
      {changed && <Notice.Root>{text.items.changed}</Notice.Root>}
      <ul className="divide-y divide-line border-y border-line-strong">
        {preview.items.map(({ slug, title, saved, guest, combined, alreadyAdded }) => (
          <li key={slug} className="py-sm">
            <div className="flex items-baseline justify-between gap-sm">
              <span className="min-w-0 wrap-anywhere font-medium">{title}</span>
              <span className="shrink-0 tabular-nums">{fill(copy.deviceOnly ? text.items.quantity : text.items.combined, { quantity: combined })}</span>
            </div>
            {!copy.deviceOnly && <p className="text-small">{fill(text.items.sources, { saved, device: guest })}</p>}
            {alreadyAdded && <p className="text-small">{text.items.alreadyCombined}</p>}
            {!alreadyAdded && combined < saved + guest && <p className="text-small font-medium">
              {combined ? fill(text.items.reduced, { wanted: saved + guest, quantity: combined }) : text.items.unavailable}
            </p>}
          </li>
        ))}
      </ul>
      {preview.discountCode && <p className="wrap-anywhere text-small">{fill(text.items.code, { code: preview.discountCode })}</p>}
      {!!preview.omittedCodes.length && <p className="wrap-anywhere text-small">{fill(text.items.omittedCodes, { codes: preview.omittedCodes.join(", ") })}</p>}
      {preview.blocked && <Notice.Root>{platformMessage(preview.blocked)}</Notice.Root>}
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
      {!cart.lines.length && <p className="text-small">{text.compare.empty}</p>}
      {cart.lines.map(({ slug, quantity }) =>
        <p key={slug} className="wrap-anywhere text-small">{quantity} × {slug.replaceAll("-", " ")}</p>
      )}
      {cart.discountCode && <p className="mt-xs wrap-anywhere text-small">{fill(text.compare.code, { code: cart.discountCode })}</p>}
    </section>
  );
}

function Compare({ status }: { status: Conflict }) {
  const tooMany = status.proposed.cart.lines.length > MAX_CART_LINES;
  return (
    <>
      <p>{text.compare.introduction}</p>
      <div className="flex flex-col gap-lg border-y border-line py-md min-portrait:flex-row">
        <Contents title={text.compare.mine} cart={status.proposed.cart} />
        <Contents title={text.compare.saved} cart={status.latest.cart} />
      </div>
      {tooMany && <Notice.Root>{formatCount(text.compare.tooManyItems, MAX_CART_LINES)}</Notice.Root>}
      <div className="flex flex-col gap-sm min-landscape:flex-row">
        {!tooMany && <Button.Root type="button" onClick={() => savedCart?.resolve(true)}>{text.compare.keepMine}</Button.Root>}
        <Button.Root type="button" variant="secondary" onClick={() => savedCart?.resolve(false)}>{common.cart.useSaved}</Button.Root>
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
    const page = pagePathname(location.pathname);
    const decisionPage = /^\/account\/?$/.test(page) || (state !== "guest-limit" && /^\/(?:cart|checkout)\/?$/.test(page));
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

  const message = state === "save-error" ? text.notice.notSaved
    : state === "cleanup-error" ? text.notice.notCleared
    : state === "load-error" ? text.notice.notChecked
    : state === "conflict" ? text.notice.conflict
    : state === "guest-limit" ? formatCount(text.notice.separate, status.count)
    : copy?.message;
  return (
    <>
      {state !== "ready" && state !== "loading" && state !== "saving" && (
        <div className="border-b border-line">
          <div className="mx-auto flex max-w-content flex-wrap items-center gap-x-lg gap-y-xs px-gutter py-sm text-small">
            <p role="status">{message}</p>
            <button ref={trigger} type="button" className="link-text font-medium" onClick={reviewCart}>
              {copy?.action ?? (prompt ? common.actions.reviewCarts : text.open)}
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
              {copy?.title ?? (state === "conflict" ? text.compare.title : text.title)}
            </h2>
            <button type="button" className="link-text link-action min-h-control min-w-control text-small" onClick={() => dialog.current?.close()}>{text.close}</button>
          </div>
          {copy && "preview" in status ? <Preview status={status} copy={copy} /> : state === "conflict" ? <Compare status={status} />
            : state === "guest-limit" ? <OversizedCart count={status.count} />
            : state === "loading" || state === "saving" ? <p role="status">{text.checkingCart}</p>
            : state !== "ready" && (
              <>
                <Notice.Root tone="error">{message}</Notice.Root>
                <Button.Root type="button" onClick={() => void savedCart?.retry()}>{common.actions.tryAgain}</Button.Root>
              </>
            )}
        </div>
      </dialog>
    </>
  );
}

export default SavedCartNotice;
