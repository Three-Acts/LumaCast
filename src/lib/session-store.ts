import { websiteSessionStore, type SessionStore } from "@three-acts/sdk/auth";
import { expireGuestRetry, forgetGuestSession } from "../components/checkout/guest-retry";
import { transportOptions } from "./website-env";

// Guest-only and read-only pages must not open an existing shopper's storage.
const anonymous: SessionStore = {
  getState: () => null,
  getToken: () => null,
  subscribe: () => () => {},
  set: () => {}
};

export const sessionStore = typeof import.meta.env === "undefined" || (import.meta.env.SITE_AUTH && !import.meta.env.SITE_READ_ONLY)
  ? /* @__PURE__ */ websiteSessionStore(transportOptions)
  : anonymous;

if (typeof window !== "undefined" && !import.meta.env?.SITE_READ_ONLY) {
  expireGuestRetry();
  window.addEventListener("pageshow", (event) => { if (event.persisted) expireGuestRetry(); });
  if (import.meta.env?.SITE_AUTH) {
    const clearOnSignIn = () => {
      if (sessionStore.getState()) forgetGuestSession();
    };
    clearOnSignIn();
    sessionStore.subscribe(clearOnSignIn);
  }
}
