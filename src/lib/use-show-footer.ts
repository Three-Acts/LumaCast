import { useLayoutEffect } from "react";

/** Bring the footer back once what is above it has stopped changing. */
export function useShowFooter(settled: boolean) {
  useLayoutEffect(() => {
    if (settled) delete document.documentElement.dataset.cartPending;
  }, [settled]);
}
