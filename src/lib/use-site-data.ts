import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import { ApiRequestError } from "@three-acts/sdk";
import { apiFetch } from "./api-client";
import { sessionStore } from "./session-store";

type Source = "member" | "live";
type Data = { value: unknown; available: number | null };
type State = { status: "loading" | "sign-in" | "denied" | "offline" | "unavailable" | "preview" }
  | ({ status: "ready" } & Data);
const anonymous = () => null;

/** The pinned package already supplies the site-scoped transport. Check the
 * response key before giving any client-specific shape to an island. */
async function read(source: Source, key: string, signal: AbortSignal): Promise<Data> {
  const init = { cache: "no-store", credentials: "omit", signal } as const;
  if (source === "member") {
    if (key.length > 128 || !/^[a-z][a-z0-9]*([.:-][a-z0-9]+)*$/.test(key)) throw new Error("Invalid resource key.");
    const item = await apiFetch<{ key: string; content: unknown }>(`/auth/resources/${encodeURIComponent(key)}`, init);
    if (item?.key !== key || !Object.hasOwn(item, "content")) throw new Error("Invalid resource.");
    return { value: item.content, available: null };
  }
  if (key.length > 80 || !/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(key)) throw new Error("Invalid live data key.");
  const item = await apiFetch<Data & { key: string; version: number }>(`/site/live/${key}`, init);
  if (item?.key !== key || !Object.hasOwn(item, "value") ||
      !Number.isSafeInteger(item.version) || item.version < 0 ||
      (item.available !== null && (!Number.isSafeInteger(item.available) || item.available < 0))) {
    throw new Error("Invalid live data.");
  }
  return { value: item.value, available: item.available };
}

/** Read only in a visible browser. Never put data in Astro props, build files,
 * browser storage, or the next account's view. Each poll waits for the last. */
export function useSiteData(source: Source, key: string, refreshSeconds = 30): State {
  const session = useSyncExternalStore(sessionStore.subscribe, sessionStore.getState, anonymous);
  const token = session?.token;
  const blocked = Boolean(session && session.user.scope !== "shop");
  const target = useMemo(() => ({ source, key, token, blocked }), [source, key, token, blocked]);
  const [current, setCurrent] = useState<{ target: typeof target; state: State }>();
  const interval = Number.isFinite(refreshSeconds) ? Math.min(3600, Math.max(5, refreshSeconds)) * 1000 : 30000;

  useLayoutEffect(() => {
    if (import.meta.env?.SITE_READ_ONLY || target.blocked || (target.source === "member" && !target.token)) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let pending: AbortController | undefined;

    function stop() {
      clearTimeout(timer);
      pending?.abort();
      pending = undefined;
    }

    function pause() {
      stop();
      setCurrent({ target, state: { status: navigator.onLine ? "loading" : "offline" } });
    }

    async function refresh() {
      stop();
      if (document.visibilityState !== "visible" || !navigator.onLine) return pause();
      const controller = new AbortController();
      pending = controller;
      const valid = () => !controller.signal.aborted && sessionStore.getToken() === (target.token ?? null);
      try {
        const result = await read(target.source, target.key, controller.signal);
        if (valid()) setCurrent({ target, state: { status: "ready", ...result } });
      } catch (error) {
        if (!valid()) return;
        const status = error instanceof ApiRequestError ? error.status : undefined;
        // Never keep earlier private content after a refusal or a failed check.
        setCurrent({ target, state: { status: status === 401 ? "sign-in" : status === 403 ? "denied" : "unavailable" } });
        if (status === 401 || status === 404) return;
      }
      if (valid()) timer = setTimeout(refresh, interval);
    }

    const restore = (event: PageTransitionEvent) => { if (event.persisted) void refresh(); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("offline", pause);
    window.addEventListener("online", refresh);
    window.addEventListener("pagehide", pause);
    window.addEventListener("pageshow", restore);
    void refresh();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("offline", pause);
      window.removeEventListener("online", refresh);
      window.removeEventListener("pagehide", pause);
      window.removeEventListener("pageshow", restore);
    };
  }, [target, interval]);

  if (import.meta.env?.SITE_READ_ONLY) return { status: "preview" };
  if (blocked) return { status: "denied" };
  if (source === "member" && !token) return { status: "sign-in" };
  return current?.target === target ? current.state : { status: "loading" };
}
