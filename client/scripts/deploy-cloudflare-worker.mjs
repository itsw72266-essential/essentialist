import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const buildOutputRoot = path.join(projectRoot, ".cloudflare", "output");
const wranglerOutputRoot = path.join(projectRoot, ".cloudflare", "wrangler-output");
const buildOutput = path.join(
  buildOutputRoot,
  "v1",
  "workers",
  "default",
);
const workerConfigPath = path.join(buildOutput, "worker.config.json");
const deployConfigPath = path.join(projectRoot, "wrangler.deploy.jsonc");

if (!fs.existsSync(workerConfigPath)) {
  throw new Error("Cloudflare build output is missing; run pnpm build:vinext first.");
}

for (const requiredPath of [
  path.join(buildOutput, "bundle", "index.js"),
  path.join(buildOutput, "assets"),
  deployConfigPath,
]) {
  if (!fs.existsSync(requiredPath)) {
    throw new Error(`Required Cloudflare deployment file is missing: ${requiredPath}`);
  }
}

const workerConfig = JSON.parse(fs.readFileSync(workerConfigPath, "utf8"));
const deployConfig = JSON.parse(fs.readFileSync(deployConfigPath, "utf8"));
if (workerConfig.name !== "essentialist-makeup-store") {
  throw new Error(
    `Unexpected Worker name in build output: ${workerConfig.name ?? "(missing)"}`,
  );
}
if (workerConfig.env?.VINEXT_KV_CACHE?.type !== "kv") {
  throw new Error("Build output does not declare the VINEXT_KV_CACHE KV binding.");
}
const kvNamespace = deployConfig.kv_namespaces?.find(
  (binding) => binding.binding === "VINEXT_KV_CACHE",
);
if (
  !kvNamespace?.id ||
  workerConfig.env.VINEXT_KV_CACHE.id !== kvNamespace.id
) {
  throw new Error("The deploy config must use the existing VINEXT_KV_CACHE namespace.");
}

const unknownArgs = process.argv.slice(2).filter((arg) => arg !== "--dry-run");
if (unknownArgs.length > 0) {
  throw new Error(`Unsupported deploy option: ${unknownArgs[0]}`);
}

const require = createRequire(import.meta.url);
const wranglerPackagePath = require.resolve("wrangler/package.json");
const wranglerPackage = JSON.parse(fs.readFileSync(wranglerPackagePath, "utf8"));
const wranglerBin = path.resolve(
  path.dirname(wranglerPackagePath),
  typeof wranglerPackage.bin === "string"
    ? wranglerPackage.bin
    : wranglerPackage.bin.wrangler,
);
const args = [wranglerBin, "deploy", "--config", deployConfigPath, "--keep-vars"];
if (process.argv.includes("--dry-run")) {
  args.push("--dry-run");
}

if (fs.existsSync(wranglerOutputRoot)) {
  throw new Error(`Temporary Wrangler output already exists: ${wranglerOutputRoot}`);
}

let result;
fs.renameSync(buildOutputRoot, wranglerOutputRoot);
try {
  result = spawnSync(process.execPath, args, {
    cwd: projectRoot,
    stdio: "inherit",
  });
} finally {
  if (fs.existsSync(buildOutputRoot)) {
    throw new Error(
      `Cannot restore Cloudflare Build Output because the path already exists: ${buildOutputRoot}`,
    );
  }
  fs.renameSync(wranglerOutputRoot, buildOutputRoot);
}

if (result.error) {
  throw result.error;
}
if (result.status !== 0) {
  process.exitCode = result.status ?? 1;
}
