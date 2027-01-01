/* eslint-disable react-refresh/only-export-components */
import type { HTMLAttributes, ReactNode } from "react";
import { cn } from "../../lib/class-names";

type RootProps = HTMLAttributes<HTMLDivElement> & {
  className?: string;
  label: ReactNode;
  value: ReactNode;
  /** An optional supporting line under the label — 14px. */
  description?: ReactNode;
};

/** A single labelled number in a 1px black border on white — trust metrics, order totals, review counts. Wrap a group of them in a `<dl>`: the label is the term, though the number shows above it. */
function Root({ className, label, value, description, ...props }: RootProps) {
  return (
    <div className={cn("flex flex-col gap-xs rounded-card border border-line-strong bg-surface p-xl", className)} {...props}>
      <dt className="text-body text-ink">{label}</dt>
      <dd className="order-first wrap-normal text-h2 font-normal text-ink">{value}</dd>
      {description && <dd className="text-small text-ink">{description}</dd>}
    </div>
  );
}

export const Stat = {
  Root
};

export type { RootProps };
