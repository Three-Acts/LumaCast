/* eslint-disable react-refresh/only-export-components */
import type { ComponentProps, ReactNode } from "react";
import { cn } from "../../lib/class-names";
import common from "../../text/common.json";
import text from "../../text/ui.json";

type NoticeTone = "info" | "success" | "error";

/** No colour left to carry tone — the leading word does instead. */
const TONE_WORD: Record<NoticeTone, string> = {
  info: text.notice.info,
  success: text.notice.success,
  error: common.error
};

const TONE_ROLE: Record<NoticeTone, "status" | "alert"> = {
  info: "status",
  success: "status",
  error: "alert"
};

type RootProps = Omit<ComponentProps<"div">, "title"> & {
  className?: string;
  tone?: NoticeTone;
  title?: ReactNode;
  children: ReactNode;
};

/**
 * An inline status message: form-submit confirmation, checkout errors, "your
 * cart changed" banners. A hairline box with a thicker left rule; the leading
 * word ("Note:"/"Success:"/"Error:") carries the tone, not colour. `error`
 * announces via `role="alert"` (interrupts); `info`/`success` use
 * `role="status"` (polite).
 */
function Root({ tone = "info", title, children, className, ...props }: RootProps) {
  const word = TONE_WORD[tone];
  return (
    <div
      role={TONE_ROLE[tone]}
      className={cn("flex flex-col gap-2xs rounded-card border border-line-strong border-s-heavy p-md text-body text-ink", className)}
      {...props}
    >
      {title ? (
        <p className="font-medium">
          <span className="me-xs">{word}</span>
          {title}
        </p>
      ) : null}
      <div>
        {!title && <span className="me-2xs font-medium">{word}</span>}
        {children}
      </div>
    </div>
  );
}

const takeFocus = (element: HTMLElement | null) => element?.focus();

/** Takes the place of a form that was sent, and the keyboard focus the form had. */
function Sent(props: Pick<RootProps, "tone" | "title" | "children">) {
  return <Root ref={takeFocus} tabIndex={-1} tone="success" className="focus-ring scroll-mt-xl self-start" {...props} />;
}

export const Notice = {
  Root,
  Sent
};

export type { NoticeTone, RootProps as NoticeRootProps };
