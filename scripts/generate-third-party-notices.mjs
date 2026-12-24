import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const ARTWORK_NOTICE_PATTERN = /^## Icon artwork\n[\s\S]*?^```text\n([\s\S]*?)\n```$/m;
const LICENSE_FILE_PATTERN = /^(?:licen[cs]e|copying|notice)(?:[._-].*)?$/i;

function packageNameFromPath(packagePath) {
  const marker = "node_modules/";
  const index = packagePath.lastIndexOf(marker);
  return packagePath.slice(index + marker.length);
}

function parentPackagePath(packagePath) {
  const nestedMarker = packagePath.lastIndexOf("/node_modules/");
  return nestedMarker === -1 ? "" : packagePath.slice(0, nestedMarker);
}

function resolveDependencyPath(packages, parentPath, dependencyName) {
  let current = parentPath;

  while (true) {
    const candidate = current
      ? `${current}/node_modules/${dependencyName}`
      : `node_modules/${dependencyName}`;
    if (packages[candidate]) return candidate;
    if (!current) return undefined;
    current = parentPackagePath(current);
  }
}

export function collectProductionPackagePaths(packageLock) {
  const packages = packageLock.packages ?? {};
  const rootPackage = packages[""];
  if (!rootPackage) throw new Error("package-lock.json is missing its root package record.");

  const queue = Object.keys(rootPackage.dependencies ?? {}).map((dependencyName) => ({
    dependencyName,
    parentPath: "",
    optional: false,
  }));
  const visited = new Set();

  while (queue.length > 0) {
    const { dependencyName, parentPath, optional } = queue.shift();
    const packagePath = resolveDependencyPath(packages, parentPath, dependencyName);

    if (!packagePath) {
      if (optional) continue;
      throw new Error(`Could not resolve production dependency ${dependencyName} from ${parentPath || "root"}.`);
    }
    if (visited.has(packagePath)) continue;
    visited.add(packagePath);

    const packageRecord = packages[packagePath];
    for (const childName of Object.keys(packageRecord.dependencies ?? {})) {
      queue.push({ dependencyName: childName, parentPath: packagePath, optional: false });
    }
    for (const childName of Object.keys(packageRecord.optionalDependencies ?? {})) {
      queue.push({ dependencyName: childName, parentPath: packagePath, optional: true });
    }
  }

  return [...visited].sort((left, right) => left.localeCompare(right, "en"));
}

function normalizeRepository(repository) {
  const value = typeof repository === "string" ? repository : repository?.url;
  return value?.replace(/^git\+/, "").replace(/\.git$/, "") ?? "";
}

function normalizedStringMap(value) {
  return Object.entries(value ?? {}).sort(([left], [right]) =>
    left.localeCompare(right, "en"),
  );
}

function assertRootLockMetadata(packageJson, rootPackage) {
  for (const field of [
    "dependencies",
    "devDependencies",
    "optionalDependencies",
    "peerDependencies",
    "engines",
  ]) {
    if (
      JSON.stringify(normalizedStringMap(packageJson[field])) !==
      JSON.stringify(normalizedStringMap(rootPackage[field]))
    ) {
      throw new Error(
        `package-lock.json root ${field} do not match package.json; refresh the lockfile with the pinned toolchain.`,
      );
    }
  }
}

function readPackageLicenseFiles(packageDir) {
  if (!existsSync(packageDir)) {
    throw new Error(`Installed package directory is missing: ${packageDir}`);
  }

  const files = readdirSync(packageDir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && LICENSE_FILE_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right, "en"));

  if (files.length === 0) {
    throw new Error(`No LICENSE, COPYING, or NOTICE file found in ${packageDir}.`);
  }

  return files.map((fileName) => ({
    fileName,
    text: readFileSync(resolve(packageDir, fileName), "utf8").trim(),
  }));
}

// Feather icons are copied into the source as path data, so they never appear in
// the dependency graph. THIRD_PARTY_NOTICES.md is the single source of their notice.
export function readArtworkNotice(noticesMarkdown) {
  const text = noticesMarkdown.match(ARTWORK_NOTICE_PATTERN)?.[1].trim();
  if (!text || !text.includes("Copyright (c)")) {
    throw new Error("THIRD_PARTY_NOTICES.md is missing the license text under ## Icon artwork.");
  }
  return text;
}

export function generateThirdPartyNotice(rootDir = repoRoot) {
  const packageJson = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
  const packageLock = JSON.parse(readFileSync(resolve(rootDir, "package-lock.json"), "utf8"));
  assertRootLockMetadata(packageJson, packageLock.packages?.[""] ?? {});
  const packagePaths = collectProductionPackagePaths(packageLock);
  const sections = [];

  for (const packagePath of packagePaths) {
    const packageDir = resolve(rootDir, packagePath);
    const installedPackage = JSON.parse(readFileSync(resolve(packageDir, "package.json"), "utf8"));
    const lockRecord = packageLock.packages[packagePath];
    if (installedPackage.version !== lockRecord.version) {
      throw new Error(
        `Installed ${packagePath} version ${String(installedPackage.version)} does not match package-lock.json ${String(lockRecord.version)}.`,
      );
    }
    const name = installedPackage.name ?? packageNameFromPath(packagePath);
    const version = lockRecord.version;
    const license = installedPackage.license ?? lockRecord.license ?? "UNKNOWN";
    const repository = normalizeRepository(installedPackage.repository);
    const licenseSections = readPackageLicenseFiles(packageDir)
      .map(({ fileName, text }) => `--- ${fileName} ---\n${text}`)
      .join("\n\n");

    sections.push(
      [
        "=".repeat(80),
        `${name}@${version}`,
        `License: ${typeof license === "string" ? license : JSON.stringify(license)}`,
        repository ? `Source: ${repository}` : undefined,
        "-".repeat(80),
        licenseSections,
      ]
        .filter(Boolean)
        .join("\n"),
    );
  }

  const artworkNotice = readArtworkNotice(readFileSync(resolve(rootDir, "THIRD_PARTY_NOTICES.md"), "utf8"));
  sections.push(
    [
      "=".repeat(80),
      "Feather (inline SVG icon path data)",
      "License: MIT",
      "Source: https://github.com/feathericons/feather",
      "-".repeat(80),
      artworkNotice,
    ].join("\n"),
  );

  const header = [
    "WideSnap Third-Party License Notices",
    "",
    "Generated deterministically from the production dependency graph in package-lock.json.",
    "The list intentionally includes installed optional production dependencies.",
    "Icon artwork copied into the source is listed last.",
    "",
  ].join("\n");

  return {
    packageCount: packagePaths.length,
    text: `${header}${sections.join("\n\n")}\n`,
  };
}

function main() {
  let result;
  try {
    result = generateThirdPartyNotice();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[third-party-notices] ${message}`);
    process.exitCode = 1;
    return;
  }
  if (process.argv.includes("--check")) {
    console.log(`[third-party-notices] Resolved license text for ${result.packageCount} production packages.`);
    return;
  }
  process.stdout.write(result.text);
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
