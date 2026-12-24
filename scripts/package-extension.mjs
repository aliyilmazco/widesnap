import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const normalizedTimestamp = new Date("1980-01-01T00:00:00.000Z");

function sortedEntries(directory) {
  return readdirSync(directory, { withFileTypes: true }).sort((left, right) =>
    left.name.localeCompare(right.name, "en"),
  );
}

function collectFiles(directory, root = directory) {
  const files = [];

  for (const entry of sortedEntries(directory)) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Release bundle must not contain symlinks: ${absolutePath}`);
    }
    if (entry.isDirectory()) {
      files.push(...collectFiles(absolutePath, root));
      continue;
    }
    if (!entry.isFile()) {
      throw new Error(`Unsupported release bundle entry: ${absolutePath}`);
    }
    files.push(relative(root, absolutePath).split(sep).join("/"));
  }

  return files;
}

function normalizeTimestamps(directory) {
  for (const entry of sortedEntries(directory)) {
    const absolutePath = resolve(directory, entry.name);
    if (entry.isDirectory()) {
      normalizeTimestamps(absolutePath);
      chmodSync(absolutePath, 0o755);
    } else {
      chmodSync(absolutePath, 0o644);
    }
    utimesSync(absolutePath, normalizedTimestamp, normalizedTimestamp);
  }
  chmodSync(directory, 0o755);
  utimesSync(directory, normalizedTimestamp, normalizedTimestamp);
}

function readOutputPath() {
  const outputIndex = process.argv.indexOf("--output");
  if (outputIndex === -1) {
    const packageJson = JSON.parse(readFileSync(resolve(repoRoot, "package.json"), "utf8"));
    return resolve(repoRoot, `widesnap-v${packageJson.version}.zip`);
  }

  const value = process.argv[outputIndex + 1];
  if (!value) throw new Error("--output requires a path.");
  return resolve(repoRoot, value);
}

export function packageExtension({
  sourceDir = resolve(repoRoot, "dist"),
  outputPath,
}) {
  const distDir = resolve(sourceDir);
  const resolvedOutputPath = resolve(outputPath);
  const checksumPath = `${resolvedOutputPath}.sha256`;

  if (!existsSync(resolve(distDir, "manifest.json"))) {
    throw new Error("dist/manifest.json is missing; run the production build first.");
  }
  if (!resolvedOutputPath.endsWith(".zip")) {
    throw new Error("Release artifact output must end in .zip.");
  }
  if (existsSync(resolvedOutputPath) || existsSync(checksumPath)) {
    throw new Error(`Refusing to overwrite an existing release artifact: ${resolvedOutputPath}`);
  }

  mkdirSync(dirname(resolvedOutputPath), { recursive: true });
  const tempRoot = mkdtempSync(resolve(tmpdir(), "widesnap-package-"));
  const stagingDir = resolve(tempRoot, "extension");
  let completed = false;

  try {
    cpSync(distDir, stagingDir, { recursive: true });
    const files = collectFiles(stagingDir);
    if (files.length === 0) throw new Error("dist is empty.");
    normalizeTimestamps(stagingDir);

    const zipResult = spawnSync("zip", ["-X", "-q", "-0", resolvedOutputPath, ...files], {
      cwd: stagingDir,
      encoding: "utf8",
      env: { ...process.env, TZ: "UTC" },
    });
    if (zipResult.status !== 0) {
      throw new Error(`zip failed: ${(zipResult.stderr || zipResult.stdout).trim()}`);
    }

    const digest = createHash("sha256").update(readFileSync(resolvedOutputPath)).digest("hex");
    writeFileSync(checksumPath, `${digest}  ${basename(resolvedOutputPath)}\n`);
    console.log(`[package-extension] Created ${resolvedOutputPath}`);
    console.log(`[package-extension] Created ${checksumPath}`);
    completed = true;
    return { checksumPath, digest, outputPath: resolvedOutputPath };
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
    if (!completed) {
      rmSync(resolvedOutputPath, { force: true });
      rmSync(checksumPath, { force: true });
    }
  }
}

function main() {
  packageExtension({ outputPath: readOutputPath() });
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
