#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { projectRoot } from "./sites-env.mjs";

const args = new Set(process.argv.slice(2));
const skipBuild = args.has("--skip-build");
const dryRun = args.has("--dry-run");

const workerName =
  process.env.CLOUDFLARE_WORKER_NAME?.trim() || "bank-passage-plan-pml";
const d1DatabaseName =
  process.env.CLOUDFLARE_D1_DATABASE_NAME?.trim() || "bank-passage-plan-pml-db";
const r2BucketName =
  process.env.CLOUDFLARE_R2_BUCKET_NAME?.trim() ||
  "bank-passage-plan-pml-bucket";
const skipR2 =
  ["1", "true", "yes"].includes(
    (process.env.CLOUDFLARE_SKIP_R2 || "").trim().toLowerCase(),
  ) || args.has("--skip-r2");
const siteOrigin = process.env.CLOUDFLARE_SITE_ORIGIN?.trim() || "";

const wranglerBin = path.join(
  projectRoot,
  "node_modules",
  "wrangler",
  "bin",
  "wrangler.js",
);
const wranglerConfigPath = path.join(
  projectRoot,
  "dist",
  "server",
  "wrangler.json",
);
const drizzleDir = path.join(projectRoot, "drizzle");

function run(command, commandArgs, { capture = false, allowFail = false } = {}) {
  const result = spawnSync(command, commandArgs, {
    cwd: projectRoot,
    env: { ...process.env, CI: "true" },
    encoding: "utf8",
    stdio: capture ? ["ignore", "pipe", "pipe"] : "inherit",
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFail) {
    if (capture) {
      if (result.stdout) process.stdout.write(result.stdout);
      if (result.stderr) process.stderr.write(result.stderr);
    }
    throw new Error(
      `Command failed (exit ${result.status}): ${command} ${commandArgs.join(" ")}`,
    );
  }
  return result;
}

function runWrangler(wranglerArgs, opts = {}) {
  return run(process.execPath, [wranglerBin, ...wranglerArgs], opts);
}

function parseJsonFromOutput(text) {
  const trimmed = text.trim();
  const start = Math.min(
    ...[trimmed.indexOf("["), trimmed.indexOf("{")].filter((i) => i >= 0),
  );
  if (!Number.isFinite(start)) return null;
  try {
    return JSON.parse(trimmed.slice(start));
  } catch {
    return null;
  }
}

function findD1DatabaseId(name) {
  const res = runWrangler(["d1", "list", "--json"], {
    capture: true,
    allowFail: true,
  });
  if (res.status !== 0) {
    throw new Error(
      `Failed to list D1 databases. Check CLOUDFLARE_API_TOKEN permissions (D1:Edit).\n${res.stderr || res.stdout}`,
    );
  }
  const list = parseJsonFromOutput(res.stdout);
  if (!Array.isArray(list)) return null;
  const match = list.find((item) => item?.name === name);
  return match?.uuid || match?.id || null;
}

function ensureD1Database(name) {
  const explicitId = process.env.CLOUDFLARE_D1_DATABASE_ID?.trim();
  if (explicitId) {
    console.log(`Using CLOUDFLARE_D1_DATABASE_ID=${explicitId} for ${name}`);
    return explicitId;
  }

  let id = findD1DatabaseId(name);
  if (id) {
    console.log(`Found existing D1 database "${name}" (${id}).`);
    return id;
  }

  console.log(`Creating D1 database "${name}"...`);
  const created = runWrangler(["d1", "create", name], {
    capture: true,
    allowFail: true,
  });
  if (created.stdout) process.stdout.write(created.stdout);
  if (created.stderr) process.stderr.write(created.stderr);

  const uuidMatch = (created.stdout + "\n" + created.stderr).match(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
  );
  id = uuidMatch?.[0] || findD1DatabaseId(name);
  if (!id) {
    throw new Error(`Could not determine D1 database_id for "${name}".`);
  }
  console.log(`Created D1 database "${name}" (${id}).`);
  return id;
}

function ensureR2Bucket(name) {
  if (skipR2) {
    console.log("Skipping R2 bucket binding (CLOUDFLARE_SKIP_R2 is set).");
    return false;
  }

  const info = runWrangler(["r2", "bucket", "info", name], {
    capture: true,
    allowFail: true,
  });
  if (info.status === 0) {
    console.log(`Found existing R2 bucket "${name}".`);
    return true;
  }

  const combinedInfo = `${info.stdout || ""}\n${info.stderr || ""}`;
  if (/enable r2|10042|not enabled|payment|subscription/i.test(combinedInfo)) {
    console.warn(
      `R2 is not enabled on this Cloudflare account yet. Deploying without BUCKET binding (all core features, D1, maps, and weather still work).`,
    );
    return false;
  }

  console.log(`Creating R2 bucket "${name}"...`);
  const created = runWrangler(["r2", "bucket", "create", name], {
    capture: true,
    allowFail: true,
  });
  if (created.status === 0) {
    console.log(`Created R2 bucket "${name}".`);
    return true;
  }

  const combinedCreate = `${created.stdout || ""}\n${created.stderr || ""}`;
  if (/already exists/i.test(combinedCreate)) {
    console.log(`R2 bucket "${name}" already exists.`);
    return true;
  }

  console.warn(
    `Could not provision R2 bucket "${name}" (deploying without BUCKET binding):\n${combinedCreate.trim()}`,
  );
  return false;
}

if (!skipBuild || !existsSync(wranglerConfigPath)) {
  console.log("Building application with vinext...");
  run(process.execPath, [path.join(projectRoot, "scripts", "run-framework.mjs"), "build"]);
}

if (!existsSync(wranglerConfigPath)) {
  throw new Error(`Expected built config at ${wranglerConfigPath}`);
}

const config = JSON.parse(readFileSync(wranglerConfigPath, "utf8"));
config.name = workerName;
config.topLevelName = workerName;

if (siteOrigin) {
  config.vars = { ...(config.vars || {}), SITE_ORIGIN: siteOrigin };
}

const relMigrationsDir = path
  .relative(path.dirname(wranglerConfigPath), drizzleDir)
  .split(path.sep)
  .join("/");

if (dryRun) {
  if (Array.isArray(config.d1_databases) && config.d1_databases.length > 0) {
    config.d1_databases[0].database_name = d1DatabaseName;
    config.d1_databases[0].migrations_dir = relMigrationsDir;
  }
  if (skipR2) {
    config.r2_buckets = [];
  }
  writeFileSync(wranglerConfigPath, JSON.stringify(config, null, 2));
  console.log("Running wrangler deploy --dry-run...");
  runWrangler(["deploy", "--config", wranglerConfigPath, "--dry-run"]);
  console.log("Dry-run succeeded.");
  process.exit(0);
}

const databaseId = ensureD1Database(d1DatabaseName);
config.d1_databases = [
  {
    binding: "DB",
    database_name: d1DatabaseName,
    database_id: databaseId,
    migrations_dir: relMigrationsDir,
  },
];

const hasR2 = ensureR2Bucket(r2BucketName);
config.r2_buckets = hasR2
  ? [{ binding: "BUCKET", bucket_name: r2BucketName }]
  : [];

writeFileSync(wranglerConfigPath, JSON.stringify(config, null, 2));

console.log(`Applying D1 migrations from ${relMigrationsDir} to "${d1DatabaseName}"...`);
runWrangler([
  "d1",
  "migrations",
  "apply",
  d1DatabaseName,
  "--remote",
  "--config",
  wranglerConfigPath,
]);

console.log(`Deploying Worker "${workerName}" to Cloudflare...`);
const deployResult = runWrangler(
  ["deploy", "--config", wranglerConfigPath, "--keep-vars"],
  { capture: true },
);
if (deployResult.stdout) process.stdout.write(deployResult.stdout);
if (deployResult.stderr) process.stderr.write(deployResult.stderr);

const urlMatch = `${deployResult.stdout}\n${deployResult.stderr}`.match(
  /https:\/\/[a-z0-9.-]+\.workers\.dev/i,
);
if (urlMatch && process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `## Bank Passage Plan PML Deployed\n\n- **Live URL:** ${urlMatch[0]}\n- **Worker:** \`${workerName}\`\n- **D1 Database:** \`${d1DatabaseName}\` (\`${databaseId}\`)\n- **R2 Storage:** ${hasR2 ? `\`${r2BucketName}\`` : "Skipped (enable R2 in Cloudflare Dashboard anytime to activate photo upload & weather overview cache)"}\n`,
  );
}
