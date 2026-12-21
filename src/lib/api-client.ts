import { ApiRequestError, createApiClient } from "@three-acts/sdk";
import { clearRejectedSession } from "@three-acts/sdk/auth";
import { sessionStore } from "./session-store";
import { transportOptions } from "./website-env";

export const { apiFetch } = createApiClient({
  ...transportOptions,
  onUnauthorized: (token) => clearRejectedSession(sessionStore, token),
  getAuthToken: (typeof import.meta.env === "undefined" || import.meta.env.SITE_AUTH) ? sessionStore.getToken : undefined
});

/** An account view may only use the session it was opened for. */
export function createShopperApiFetch(userId: string) {
  return createApiClient({
    ...transportOptions,
    onUnauthorized: (token) => clearRejectedSession(sessionStore, token),
    getAuthToken: () => {
      const session = sessionStore.getState();
      if (session?.user.id !== userId) {
        throw new ApiRequestError("api", "session_changed", "Your session changed. Sign in again.", 401);
      }
      return session.token;
    }
  }).apiFetch;
}
