import { createAuthClient } from "@three-acts/sdk/auth";
import { apiFetch } from "./api-client";
import { sessionStore } from "./session-store";

export const authClient = /* @__PURE__ */ createAuthClient({ apiFetch, store: sessionStore, scope: "shop" });
