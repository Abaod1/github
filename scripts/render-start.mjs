#!/usr/bin/env node
/**
 * Render start: Nitro bundles PGLite but not its wasm/data files.
 * Copy them beside the bundle, then listen on 0.0.0.0:$PORT.
 */
import { copyFileSync, existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const libs = join(root, ".output/server/_libs");
const server = join(root, ".output/server/index.mjs");

if (!existsSync(server)) {
  console.error("Missing .output/server/index.mjs — run npm run build on Render first.");
  process.exit(1);
}

try {
  const dist = dirname(require.resolve("@electric-sql/pglite"));
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    const from = join(dist, name);
    if (existsSync(from)) copyFileSync(from, join(libs, name));
  }
} catch (err) {
  console.error("[start] could not copy PGLite runtime files:", err);
}

const child = spawn(process.execPath, [server], {
  stdio: "inherit",
  env: { ...process.env, HOST: process.env.HOST || "0.0.0.0" },
});
child.on("exit", (code) => process.exit(code ?? 1));
