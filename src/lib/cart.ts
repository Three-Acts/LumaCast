import { createCartStore, createSavedCart, type SavedCartStatus } from "@three-acts/sdk/commerce";
import { createShopperApiFetch } from "./api-client";
import { sessionStore } from "./session-store";
import { siteStorageScope } from "./website-env";

const guest = createCartStore({
  key: `three-acts:cart:v1${siteStorageScope}`,
  // Draft iframes lack storage access. Read-only staging must also ignore existing shopper data.
  storage: import.meta.env?.SITE_READ_ONLY ? null : undefined
});
export const savedCart = import.meta.env?.PUBLIC_SAVED_CART === "true" && import.meta.env.SITE_AUTH &&
  !import.meta.env.SITE_READ_ONLY && typeof window !== "undefined"
  ? createSavedCart({
    guest, session: sessionStore, apiFetchFor: createShopperApiFetch, scope: `three-acts:saved-cart:v1${siteStorageScope}`
  })
  : undefined;
export const cartStore = savedCart?.store ?? guest;
export const cartReady = () => savedCart?.ready() ?? Promise.resolve(true);
export const flushCart = () => savedCart?.flush() ?? Promise.resolve(cartStore.getPersistence() === "saved");
export const idleCart = (): SavedCartStatus => ready;
const ready: SavedCartStatus = { state: "ready" };
export const reviewCart = () => document.dispatchEvent(new Event("three-acts:review-cart"));
