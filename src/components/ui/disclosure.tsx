import type { ReactNode } from "react";

type DisclosureProps = { title: ReactNode; open?: boolean; children: ReactNode };

/** A question that opens to its answer, one row of a ruled list. A native `<details>`, so it needs no script. */
export function Disclosure({ title, open, children }: DisclosureProps) {
  return (
    <details open={open} className="group border-t border-line-strong">
      <summary className="focus-ring fills -mx-sm flex cursor-pointer list-none items-center justify-between gap-md px-sm py-lg text-body font-medium text-ink transition-colors [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="shrink-0 text-h3 leading-none transition-transform group-open:rotate-45">
          +
        </span>
      </summary>
      <div className="pb-lg">{children}</div>
    </details>
  );
}
