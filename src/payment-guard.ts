import type { Payments } from "@three-acts/sdk/payments";
import { relative, sep } from "node:path";
import type { Plugin } from "vite";

type Variables = Record<string, string | undefined>;

const isPublic = /^(?:PUBLIC|VITE)_/;
const secretName = /SECRET|PASSWORD|PASSPHRASE|PRIVATE/i;
const secretValue = /^(?:[sr]k_(?:live|test)_|whsec_)/;

/** Variables named PUBLIC_ or VITE_ are copied into browser code. Fail the build when one holds a secret. */
export function assertPrivateSecrets(env: Variables, payments?: Payments) {
  const secrets = new Set(Object.keys(env).filter((name) => secretName.test(name)));
  try {
    // The adapter itself says which of its variables are secret.
    payments?.({ site: "", value: (name) => env[name], secret(name) { secrets.add(name); return env[name] ?? ""; } });
  } catch { /* The function reports a missing variable when the site takes payments. */ }
  // Short values, such as a passphrase in a demo, may match by accident.
  const values = new Set([...secrets].filter((name) => !isPublic.test(name)).map((name) => env[name]?.trim() ?? "").filter((value) => value.length >= 8));
  for (const name of new Set([...secrets, ...Object.keys(env)])) {
    if (!isPublic.test(name)) continue;
    const value = env[name]?.trim();
    if (secrets.has(name) || (value && (secretValue.test(value) || values.has(value)))) {
      throw new Error(`${name} would put a secret in browser code. Use a name without PUBLIC_ or VITE_, and replace the secret if it was published.`);
    }
  }
}

/** Fail when browser code reaches the payment function, `src/payments` or the SDK's payment code. */
export function paymentGuard(): Plugin {
  let root = "";
  return {
    name: "three-acts-payment-guard",
    enforce: "pre",
    applyToEnvironment: ({ name }) => name === "client",
    configResolved(config) {
      root = config.root;
    },
    resolveId(source, importer) {
      if (source === "@three-acts/sdk/payments") this.error(`Browser code imports ${source}${importer ? ` in ${relative(root, importer)}` : ""}.`);
    },
    load(id) {
      const file = relative(root, id.split("?", 1)[0]).split(sep).join("/");
      if (/^(?:api\/|src\/payments(?:\/|\.ts$))/.test(file)) this.error(`Browser code imports ${file}, which may only run in the payment function.`);
    }
  };
}
