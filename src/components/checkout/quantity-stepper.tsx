import { useState, type ChangeEvent, type FocusEvent } from "react";
import { MAX_CART_QUANTITY } from "@three-acts/sdk/commerce";
import { cn } from "../../lib/class-names";
import { fill } from "../../lib/text";
import text from "../../text/cart.json";

const MIN = 1;

function clamp(value: number, max: number): number {
  if (!Number.isFinite(value)) return MIN;
  return Math.min(max, Math.max(MIN, Math.round(value)));
}

type QuantityStepperProps = {
  quantity: number;
  onChange: (next: number) => void;
  /** Accessible name for the control, e.g. `Quantity for Ethiopia Yirgacheffe`. */
  label: string;
  /** Upper bound (e.g. live inventory). Defaults to the cart's own 99-unit cap. */
  max?: number;
  /** Told when more than `max` was asked for. */
  onLimit?: (max: number) => void;
  size?: "sm" | "md";
  disabled?: boolean;
  className?: string;
};

/**
 * A quantity stepper: minus/plus `<button>`s plus a directly-editable number
 * input, all keyboard-operable. Commits on blur/Enter so a shopper can type a
 * quantity outright instead of clicking +/- repeatedly.
 */
export function QuantityStepper({ quantity, onChange, label, max = MAX_CART_QUANTITY, onLimit, size = "sm", disabled, className }: QuantityStepperProps) {
  const [draft, setDraft] = useState(String(quantity));
  // Tracks the `quantity` the draft was last synced from. Adjusting state
  // during render (React's documented pattern for "a prop changed, reset
  // some derived state") instead of a `useEffect` — this keeps the visible
  // text in sync when `quantity` changes from outside this control (another
  // tab via the cart store's `storage` sync, a sibling control changing the
  // same line) without an extra post-commit render.
  const [syncedQuantity, setSyncedQuantity] = useState(quantity);
  if (quantity !== syncedQuantity) {
    setSyncedQuantity(quantity);
    setDraft(String(quantity));
  }

  function commit(next: number) {
    const clamped = clamp(next, max);
    // Only the store can accept a change. A rejected edit must not leave the
    // field showing a different number from the confirmed line and quote.
    setDraft(String(quantity));
    if (clamped !== quantity) onChange(clamped);
    if (next > max) onLimit?.(max);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    setDraft(event.target.value.replace(/[^0-9]/g, ""));
  }

  function handleBlur(event: FocusEvent<HTMLInputElement>) {
    // Tabbing past a line must not silently accept a reduced stock limit.
    if (disabled || !event.target.value) setDraft(String(quantity));
    else if (event.target.value !== String(quantity)) commit(Number(event.target.value));
  }

  // `aria-disabled` rather than `disabled`: a button that reaches its limit, or waits for a save, keeps focus.
  const atMin = disabled || quantity <= MIN;
  const atMax = disabled || quantity >= max;
  const stepClass = cn(
    "focus-ring flex items-center justify-center text-ink transition-colors fills aria-disabled:cursor-not-allowed aria-disabled:opacity-disabled",
    size === "sm" ? "size-control-sm" : "size-control"
  );

  return (
    <div className={cn("inline-flex items-center border border-line-strong rounded-control", className)}>
      <button
        type="button"
        aria-label={fill(text.stepper.decrease, { label })}
        aria-disabled={atMin}
        onClick={() => { if (!atMin) commit(quantity - 1); }}
        className={stepClass}
      >
        <span aria-hidden="true">−</span>
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft}
        readOnly={disabled}
        aria-disabled={disabled}
        onChange={handleInputChange}
        onBlur={handleBlur}
        onKeyDown={(event) => {
          if (disabled) return;
          if (event.key === "Escape") {
            setDraft(String(quantity));
          } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
            event.preventDefault();
            commit(Number(draft || quantity) + (event.key === "ArrowUp" ? 1 : -1));
          } else if (event.key === "Enter") {
            event.preventDefault();
            if (draft) commit(Number(draft));
            else setDraft(String(quantity));
          }
        }}
        className={cn("focus-ring w-control border-x border-line-strong bg-surface text-center text-ink", size === "sm" ? "h-control-sm text-small" : "h-control text-body")}
      />
      <button
        type="button"
        aria-label={fill(text.stepper.increase, { label })}
        aria-disabled={atMax}
        onClick={() => { if (!disabled) commit(quantity + 1); }}
        className={stepClass}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

export default QuantityStepper;
