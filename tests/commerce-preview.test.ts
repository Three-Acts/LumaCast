import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createServer } from "vite";

// Exercise the same build flag as the Astro islands, without running a website build.
async function renderShop(t: TestContext, readOnly: boolean) {
  const cacheDir = await mkdtemp(join(tmpdir(), "commerce-preview-"));
  t.after(() => rm(cacheDir, { recursive: true, force: true }));
  const vite = await createServer({
    root: fileURLToPath(new URL("..", import.meta.url)),
    configFile: false, envDir: false, cacheDir,
    server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true },
    define: {
      "import.meta.env.SITE_READ_ONLY": JSON.stringify(readOnly),
      "import.meta.env.SITE_AUTH": "true",
      "import.meta.env.CONTENT_SOURCE": JSON.stringify("mock")
    }
  });
  t.after(() => vite.close());
  // An isolated preview cannot read either store. Check the initial cart import, too.
  const storageAccess: string[] = [];
  const original = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      get localStorage() { storageAccess.push("local"); throw new Error("Storage is disabled"); },
      get sessionStorage() { storageAccess.push("session"); throw new Error("Storage is disabled"); },
      addEventListener() {}
    }
  });
  try {
    await vite.ssrLoadModule("/src/lib/cart.ts");
  } finally {
    if (original) Object.defineProperty(globalThis, "window", original);
    else Reflect.deleteProperty(globalThis, "window");
  }
  const { ProductOptions } = await vite.ssrLoadModule("/src/components/islands/product-options.tsx");
  const { ProductReviews } = await vite.ssrLoadModule("/src/components/islands/product-reviews.tsx");
  const options = ["web", "cms"].map(slug => ({
    kind: "local", title: slug, summary: "Choose your edition",
    offer: { slug, productId: slug, sku: slug, title: slug, price: 245.35, currency: "USD", availability: "in_stock", inventory: 4 }
  }));
  return {
    vite, storageAccess,
    offers: renderToStaticMarkup(createElement(ProductOptions, { options })),
    reviews: renderToStaticMarkup(createElement(ProductReviews, { slug: "web" }))
  };
}

test("read-only comparisons retain prices and links without checking stock, cart storage or reviews", async t => {
  const { vite, offers, reviews, storageAccess } = await renderShop(t, true);
  assert.deepEqual(storageAccess, []);
  assert.match(offers, /href="\/shop\/web"/);
  assert.match(offers, /href="\/shop\/cms"/);
  assert.equal(offers.match(/245\.35/g)?.length, 2);
  assert.equal(offers.match(/<button[^>]*disabled[^>]*>Add to cart<\/button>/g)?.length, 2);
  assert.equal(offers.match(/Shopping is disabled in preview\./g)?.length, 2);
  assert.doesNotMatch(offers, /Checking stock|Check availability|Retry save|Confirming availability/);
  assert.match(reviews, /Customer reviews are unavailable in preview/);
  const { CartSaveNotice } = await vite.ssrLoadModule("/src/components/checkout/cart-save-notice.tsx");
  assert.equal(renderToStaticMarkup(createElement(CartSaveNotice)), "");
  // Simulate a hydrated subscription. In preview it needs neither DOM listeners nor a live API.
  const catalogue = await vite.ssrLoadModule("/src/components/checkout/product-catalogue.ts");
  const unsubscribe = catalogue.subscribeCatalogue(() => assert.fail("preview catalogue changed"));
  assert.equal(catalogue.getCatalogue(), catalogue.getStaticCatalogue());
  unsubscribe();
});

test("interactive stores retain stock and review checks, sign-in and sign-out", async t => {
  const headers: (string | null)[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init?: RequestInit) => {
    headers.push(new Headers(init?.headers).get("Authorization"));
    return Response.json({ ok: true, data: {
      token: "fixture", expiresAt: "2099-01-01T00:00:00Z",
      user: { id: "buyer", email: "buyer@example.test", name: "Buyer", scope: "shop" }
    } });
  });
  const { vite, offers, reviews, storageAccess } = await renderShop(t, false);
  assert.ok(storageAccess.includes("local"));
  assert.ok(storageAccess.includes("session"));
  assert.equal(offers.match(/Checking stock/g)?.length, 2);
  assert.match(reviews, /Loading reviews/);
  assert.doesNotMatch(offers + reviews, /in preview/);

  const { authClient } = await vite.ssrLoadModule("/src/lib/session.ts");
  await authClient.signIn({ email: "buyer@example.test", password: "fixture" });
  assert.equal(authClient.getSession().user.id, "buyer");
  await authClient.signOut();
  assert.equal(authClient.getSession(), null);
  assert.deepEqual(headers, [null, "Bearer fixture"]);
});
