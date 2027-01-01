import type { ReactNode } from "react";

/**
 * Server-rendered below the button of a form that waits for its script. It stays
 * hidden for a few seconds, then shows, so a script that fails still leaves a
 * way forward. CSS does the waiting: no script is there to do it. The status
 * region is in the page from the start, so screen readers announce the message
 * when it appears. Render it only until ready, in a form with `gap-lg`, or
 * `gap-sm` when `tight`: it takes back that gap while it has nothing to show.
 */
export function StalledHelp({ tight = false, children }: { tight?: boolean; children: ReactNode }) {
  return (
    <div role="status" className={tight ? "-mt-sm" : "-mt-lg"}>
      <p className="stalled-help text-body text-ink">
        <span className={tight ? "block pt-sm" : "block pt-lg"}>{children}</span>
      </p>
    </div>
  );
}
