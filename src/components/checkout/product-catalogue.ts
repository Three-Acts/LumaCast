import { shopApiPaths, type Product } from "@three-acts/sdk/commerce";
import { apiFetch } from "../../lib/api-client";

type Catalogue = { status: "checking" | "error" | "ready"; products?: Map<string, Product> };
const initial: Catalogue = { status: "checking" };
let catalogue = initial;
let request: Promise<Product[]> | undefined;
const listeners = new Set<() => void>();

function publish(next: Catalogue) {
  catalogue = next;
  for (const listener of listeners) listener();
}

export const getCatalogue = () => catalogue;
export const getStaticCatalogue = () => initial;

/** Shop grids and hydrated controls share one read. An add always starts a fresh check. */
export function loadProducts({ fresh = false } = {}): Promise<Product[]> {
  if (!fresh && request && catalogue.status !== "error") return request;
  const current: Promise<Product[]> = apiFetch<{ products: Product[] }>(shopApiPaths.products())
    .then(({ products }) => {
      if (request !== current) return request!;
      publish({ status: "ready", products: indexBySlug(products) });
      return products;
    }).catch((error: unknown) => {
      if (request !== current) return request!;
      publish({ ...catalogue, status: "error" });
      throw error;
    });
  request = current;
  publish({ ...catalogue, status: "checking" });
  return current;
}

export function refreshProducts() {
  void loadProducts({ fresh: true }).catch(() => { /* Displayed through catalogue.status. */ });
}

function resume(event: Event) {
  if (document.visibilityState === "visible" && (event.type !== "pageshow" || (event as PageTransitionEvent).persisted)) refreshProducts();
}

export function subscribeCatalogue(listener: () => void) {
  // Keep the preview snapshot's prices and badges. There is no live catalogue to refresh.
  if (import.meta.env?.SITE_READ_ONLY) return () => {};
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("pageshow", resume);
    window.addEventListener("online", refreshProducts);
    refreshProducts();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("online", refreshProducts);
    }
  };
}

export function indexBySlug(products: readonly Product[]): Map<string, Product> {
  return new Map(products.map((product) => [product.slug, product]));
}
