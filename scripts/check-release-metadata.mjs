import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const RELEASE_TAG_PATTERN = /^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function validateReleaseMetadata({ packageJson, packageLock, manifest, changelog, tagName }) {
  const errors = [];
  const version = packageJson.version;
  const versions = [
    ["package.json", version],
    ["package-lock.json", packageLock.version],
    ["package-lock.json root package", packageLock.packages?.[""]?.version],
    ["manifest.json", manifest.version],
  ];

  if (!/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version ?? "")) {
    errors.push(`package.json version must be strict X.Y.Z semver; found ${String(version)}.`);
  }

  for (const [source, candidate] of versions.slice(1)) {
    if (candidate !== version) {
      errors.push(`${source} version ${String(candidate)} does not match package.json ${String(version)}.`);
    }
  }

  if (manifest.minimum_chrome_version !== "130") {
    errors.push(
      `manifest.json minimum_chrome_version must be 130; found ${String(manifest.minimum_chrome_version)}.`,
    );
  }

  const changelogHeading = new RegExp(
    `^## \\[${escapeRegExp(version ?? "")}\\] - \\d{4}-\\d{2}-\\d{2}$`,
    "m",
  );
  if (!changelogHeading.test(changelog)) {
    errors.push(`CHANGELOG.md must contain a dated ## [${String(version)}] release heading.`);
  }

  const unreleasedMarker = "## [Unreleased]";
  if (!changelog.includes(unreleasedMarker)) {
    errors.push("CHANGELOG.md must retain its ## [Unreleased] heading.");
  }

  if (tagName) {
    if (!RELEASE_TAG_PATTERN.test(tagName)) {
      errors.push(`Release tag ${tagName} must use strict vX.Y.Z format.`);
    }
    if (tagName !== `v${version}`) {
      errors.push(`Release tag ${tagName} does not match package version v${String(version)}.`);
    }

    const unreleasedStart = changelog.indexOf(unreleasedMarker);
    const unreleasedContentStart =
      unreleasedStart === -1 ? -1 : changelog.indexOf("\n", unreleasedStart) + 1;
    const nextReleaseStart =
      unreleasedContentStart <= 0 ? -1 : changelog.indexOf("\n## [", unreleasedContentStart);
    const unreleasedContent =
      unreleasedContentStart <= 0
        ? ""
        : changelog.slice(
            unreleasedContentStart,
            nextReleaseStart === -1 ? changelog.length : nextReleaseStart,
          );
    if (unreleasedContent.trim()) {
      errors.push("CHANGELOG.md [Unreleased] must be empty before creating a release tag.");
    }
  }

  return errors;
}

function readJson(path) {
  return JSON.parse(readFileSync(path, "utf8"));
}

function readTagName() {
  const tagIndex = process.argv.indexOf("--tag");
  if (tagIndex !== -1) {
    const value = process.argv[tagIndex + 1];
    if (!value) throw new Error("--tag requires a value.");
    return value;
  }

  return process.env.GITHUB_REF_TYPE === "tag" ? process.env.GITHUB_REF_NAME : undefined;
}

function main() {
  const versionInputs = {
    packageJson: readJson(resolve(repoRoot, "package.json")),
    packageLock: readJson(resolve(repoRoot, "package-lock.json")),
    manifest: readJson(resolve(repoRoot, "manifest.json")),
    changelog: readFileSync(resolve(repoRoot, "CHANGELOG.md"), "utf8"),
    tagName: readTagName(),
  };
  const errors = validateReleaseMetadata(versionInputs);

  if (errors.length > 0) {
    for (const error of errors) console.error(`[release-metadata] ${error}`);
    process.exitCode = 1;
    return;
  }

  const suffix = versionInputs.tagName ? ` and tag ${versionInputs.tagName}` : "";
  console.log(`[release-metadata] Version ${versionInputs.packageJson.version}${suffix} is consistent.`);
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
