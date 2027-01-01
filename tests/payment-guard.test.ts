import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { definePayments } from "@three-acts/sdk/payments";
import { build } from "vite";
import { assertPrivateSecrets, paymentGuard } from "../src/payment-guard";
import { stripe } from "../src/payments/stripe";

const root = fileURLToPath(new URL("..", import.meta.url));
const privateKey = "sk_test_" + "x".repeat(24);

test("the build refuses a secret in a variable that browsers can read, and never repeats its value", () => {
  const acme = definePayments(({ secret }) => {
    secret("ACME_MERCHANT_KEY");
    return assert.fail("only the names are needed");
  });
  const refused: [Record<string, string>, Parameters<typeof assertPrivateSecrets>[1]?][] = [
    [{ PUBLIC_STRIPE_SECRET_KEY: privateKey }],
    [{ VITE_PAYMENT_SITE_SECRET: "" }],
    [{ PUBLIC_ACME_PASSPHRASE: "open sesame" }],
    [{ PUBLIC_STRIPE_KEY: privateKey }],
    [{ VITE_HOOK: "whsec_" + "x".repeat(24) }],
    [{ PUBLIC_KEY: "a-private-value", PAYMENT_SITE_SECRET: "a-private-value" }],
    [{ PUBLIC_MERCHANT: "merchant-key-1", ACME_MERCHANT_KEY: "merchant-key-1" }, acme]
  ];
  for (const [env, payments] of refused) {
    assert.throws(() => assertPrivateSecrets(env, payments), (error: Error) => {
      assert.match(error.message, /^(?:PUBLIC|VITE)_[A-Z_]+ would put a secret in browser code/);
      for (const value of Object.values(env)) assert.ok(!value || !error.message.includes(value));
      return true;
    }, Object.keys(env)[0]);
  }
});

test("the build accepts private secrets and ordinary public variables", () => {
  const env = {
    PUBLIC_WORKSPACE: "example", PUBLIC_SITE: "main", PUBLIC_API_URL: "https://api.example.test/api", VITE_SITE_URL: "https://example.test",
    PUBLIC_STRIPE_PUBLISHABLE_KEY: "pk_test_" + "x".repeat(24), PUBLIC_EMPTY: "",
    STRIPE_SECRET_KEY: privateKey, STRIPE_WEBHOOK_SECRET: "whsec_" + "x".repeat(24), PAYMENT_SITE_SECRET: "s".repeat(64), DEMO_PASSWORD: "example"
  };
  assert.doesNotThrow(() => assertPrivateSecrets(env, definePayments(stripe)));
  assert.doesNotThrow(() => assertPrivateSecrets({}, definePayments(stripe)), "a site can build before its keys are set");
});

function bundle(code: string, ssr = false) {
  return build({
    root, configFile: false, envFile: false, logLevel: "silent",
    plugins: [
      { name: "entry", resolveId: (id) => id === "entry" ? `${root}src/entry.ts` : undefined, load: (id) => id === `${root}src/entry.ts` ? code : undefined },
      paymentGuard()
    ],
    build: { write: false, ssr, rollupOptions: { input: "entry" } }
  });
}

test("browser code cannot import payment code", async () => {
  for (const [source, named] of [
    ["@three-acts/sdk/payments", /Browser code imports @three-acts\/sdk\/payments in src\/entry\.ts/],
    ["./payments", /Browser code imports src\/payments\.ts/],
    ["../api/payments/[action]", /Browser code imports api\/payments\/\[action\]\.ts/]
  ] as const) {
    const code = `import * as code from "${source}"; console.log(code);`;
    await assert.rejects(bundle(code), named);
    await assert.doesNotReject(bundle(code, true), "code that runs on the server may");
  }
  await assert.doesNotReject(bundle('import { site } from "./site"; console.log(site);'));
});
