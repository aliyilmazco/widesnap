import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");

export const REQUIRED_PERMISSIONS = [
  "activeTab",
  "downloads",
  "storage",
  "scripting",
  "unlimitedStorage",
];
export const OPTIONAL_PERMISSIONS = ["offscreen", "tabCapture"];
export const EXPECTED_SCREENSHOTS = [
  "screenshot-1-editor-1280x800.png",
  "screenshot-2-annotate-1280x800.png",
  "screenshot-3-export-1280x800.png",
  "screenshot-4-video-editor-1280x800.png",
];

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right, "en"));
}

function sameValues(left, right) {
  return JSON.stringify(sorted(left)) === JSON.stringify(sorted(right));
}

function extractSection(markdown, heading) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => line.trim() === heading);
  if (start === -1) throw new Error(`Missing Markdown section: ${heading}`);

  const headingLevel = heading.match(/^#+/)?.[0].length ?? 1;
  let end = lines.length;
  for (let index = start + 1; index < lines.length; index += 1) {
    const match = /^(#+)\s+/.exec(lines[index]);
    if (match && match[1].length <= headingLevel) {
      end = index;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n").trim();
}

export function extractSinglePurpose(markdown, heading) {
  return extractSection(markdown, heading)
    .replace(/^```(?:text)?\s*$/gm, "")
    .trim()
    .replace(/\s+/g, " ");
}

export function extractDocumentedPermissions(publishing, kind) {
  const match = new RegExp(`^- contain exactly these ${kind} permissions: (.+)$`, "m")
    .exec(publishing);
  if (!match) return [];
  return [...match[1].matchAll(/`([^`]+)`/g)].map((permission) => permission[1]);
}

export function extractScreenshotNames(markdown) {
  return [...new Set(markdown.match(/screenshot-\d+-[a-z0-9-]+\.png/g) ?? [])];
}

export function validateReleaseDocs({ manifest, publishing, englishListing, assetReadme }) {
  const errors = [];
  const manifestRequired = manifest.permissions ?? [];
  const manifestOptional = manifest.optional_permissions ?? [];
  const documentedRequired = extractDocumentedPermissions(publishing, "required");
  const documentedOptional = extractDocumentedPermissions(publishing, "optional");

  if (!sameValues(manifestRequired, REQUIRED_PERMISSIONS)) {
    errors.push("manifest.json required permissions differ from the release contract.");
  }
  if (!sameValues(manifestOptional, OPTIONAL_PERMISSIONS)) {
    errors.push("manifest.json optional permissions differ from the release contract.");
  }
  if (!sameValues(documentedRequired, manifestRequired)) {
    errors.push("PUBLISHING.md required permissions do not match manifest.json.");
  }
  if (!sameValues(documentedOptional, manifestOptional)) {
    errors.push("PUBLISHING.md optional permissions do not match manifest.json.");
  }

  let publishingPurpose = "";
  let listingPurpose = "";
  try {
    publishingPurpose = extractSinglePurpose(publishing, "### Single Purpose");
    listingPurpose = extractSinglePurpose(englishListing, "## Single Purpose");
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error));
  }
  if (publishingPurpose && listingPurpose && publishingPurpose !== listingPurpose) {
    errors.push("PUBLISHING.md single-purpose text does not match docs/store-listing.md.");
  }

  for (const [source, markdown] of [
    ["PUBLISHING.md", publishing],
    ["docs/store-listing.md", englishListing],
    ["docs/store-assets/README.md", assetReadme],
  ]) {
    const screenshots = extractScreenshotNames(markdown);
    if (!sameValues(screenshots, EXPECTED_SCREENSHOTS)) {
      errors.push(`${source} screenshot list does not match the approved store set.`);
    }
  }

  return errors;
}

function main() {
  const errors = validateReleaseDocs({
    manifest: JSON.parse(readFileSync(resolve(repoRoot, "manifest.json"), "utf8")),
    publishing: readFileSync(resolve(repoRoot, "PUBLISHING.md"), "utf8"),
    englishListing: readFileSync(resolve(repoRoot, "docs", "store-listing.md"), "utf8"),
    assetReadme: readFileSync(resolve(repoRoot, "docs", "store-assets", "README.md"), "utf8"),
  });

  if (errors.length > 0) {
    for (const error of errors) console.error(`[release-docs] ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log("[release-docs] Permissions, single purpose, and screenshot references are aligned.");
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
