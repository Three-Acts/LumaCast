import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const script = join(process.cwd(), "scripts/install-platform.mjs");
// A stand-in release, so this also passes on a site that has moved to the registry.
const archive = "three-acts-sdk-1.2.3.tgz";
const contents = "stand-in archive";
const pinned = { release: "v1.2.3", artifacts: { [archive]: createHash("sha256").update(contents).digest("hex") } };

async function checkout(t: { after(fn: () => Promise<void>): void }, sdk: string) {
  const root = await mkdtemp(join(tmpdir(), "install-platform-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await writeFile(join(root, "package.json"), JSON.stringify({ dependencies: { "@three-acts/sdk": sdk } }));
  const install = (releaseDir = "") => spawnSync(process.execPath, [script], {
    cwd: root, encoding: "utf8",
    env: { ...process.env, THREE_ACTS_RELEASE_OFFLINE: "1", THREE_ACTS_RELEASE_DIR: releaseDir, THREE_ACTS_RELEASE_READ_TOKEN: "" }
  });
  return { root, install };
}

test("the pinned archive still installs from the vendored copy, offline and without a token", async (t) => {
  const { root, install } = await checkout(t, "file:.platform/releases/" + archive);
  await writeFile(join(root, "platform-release.json"), JSON.stringify(pinned));
  assert.notEqual(install().status, 0, "a missing archive must fail");
  await mkdir(join(root, "vendor"));
  await writeFile(join(root, "vendor", archive), "tampered");
  assert.notEqual(install().status, 0, "a changed archive must fail");
  await writeFile(join(root, "vendor", archive), contents);
  assert.equal(install().status, 0);
  await access(join(root, ".platform/releases", archive));
});

test("a registry version needs no pinned release", async (t) => {
  const { root, install } = await checkout(t, "^0.4.0");
  const result = install();
  assert.equal(result.status, 0, result.stderr);
  await assert.rejects(access(join(root, ".platform")));
});

test("a release directory without the archive says which file and why nothing else was tried", async (t) => {
  const { root, install } = await checkout(t, "file:.platform/releases/" + archive);
  await writeFile(join(root, "platform-release.json"), JSON.stringify(pinned));
  await mkdir(join(root, "vendor"));
  await writeFile(join(root, "vendor", archive), contents);
  const result = install(join(root, "elsewhere"));
  assert.notEqual(result.status, 0);
  assert.ok(result.stderr.includes(join(root, "elsewhere", archive)), result.stderr);
  assert.match(result.stderr, /THREE_ACTS_RELEASE_DIR replaces every other source/);
  assert.doesNotMatch(result.stderr, /ENOENT/);
});
