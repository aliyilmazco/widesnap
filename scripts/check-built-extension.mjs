import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { generateThirdPartyNotice } from "./generate-third-party-notices.mjs";

const distDir = join(process.cwd(), "dist");
const manifestPath = join(distDir, "manifest.json");
const publicDir = join(distDir, "public");
const expectedPermissions = ["activeTab", "downloads", "scripting", "storage", "unlimitedStorage"];
const expectedOptionalPermissions = ["offscreen", "tabCapture"];
const expectedMinimumChromeVersion = "130";

function fail(message) {
  console.error(message);
  process.exit(1);
}

function listFiles(dir) {
  return readdirSync(dir).flatMap((entry) => {
    const fullPath = join(dir, entry);
    const stat = lstatSync(fullPath);

    if (stat.isSymbolicLink()) {
      fail(`dist must not contain symlinks: ${fullPath}`);
    }

    if (stat.isDirectory()) {
      return listFiles(fullPath);
    }
    if (!stat.isFile()) {
      fail(`dist contains an unsupported filesystem entry: ${fullPath}`);
    }

    return [fullPath];
  });
}

if (!existsSync(manifestPath)) {
  fail("dist/manifest.json was not generated.");
}

if (existsSync(publicDir)) {
  fail("dist should not contain public/. Reference Vite public assets from extension-root paths.");
}

const disallowedFiles = listFiles(distDir).filter((filePath) => {
  const relativePath = relative(distDir, filePath);
  const parts = relativePath.split(sep);
  const fileName = basename(filePath);
  const isTestArtifact =
    parts.some((part) => ["__tests__", "test", "tests", "e2e"].includes(part)) ||
    /\.(?:spec|test)\.[^.]+$/i.test(fileName);
  const isUncompiledSource = /\.(?:[cm]?ts|tsx|jsx|vue|svelte|scss|sass|less|mdx?)$/i.test(
    fileName,
  );

  return (
    parts.some((part) => part.startsWith(".")) ||
    parts.includes("node_modules") ||
    isTestArtifact ||
    isUncompiledSource ||
    fileName.endsWith(".map") ||
    /^package(?:-lock)?\.json$/.test(fileName)
  );
});

if (disallowedFiles.length > 0) {
  fail(`dist contains files that should not ship:\n${disallowedFiles.join("\n")}`);
}

const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
const actualPermissions = [...(manifest.permissions ?? [])].sort();

if (JSON.stringify(actualPermissions) !== JSON.stringify([...expectedPermissions].sort())) {
  fail(
    `dist/manifest.json permissions must be exactly ${expectedPermissions.join(", ")}; found ${actualPermissions.join(", ")}.`,
  );
}
const actualOptionalPermissions = [...(manifest.optional_permissions ?? [])].sort();
if (JSON.stringify(actualOptionalPermissions) !== JSON.stringify([...expectedOptionalPermissions].sort())) {
  fail(
    `dist/manifest.json optional_permissions must be exactly ${expectedOptionalPermissions.join(", ")}; found ${actualOptionalPermissions.join(", ")}.`,
  );
}

if (manifest.incognito !== "not_allowed") {
  fail('dist/manifest.json must set incognito to "not_allowed".');
}
if (manifest.minimum_chrome_version !== expectedMinimumChromeVersion) {
  fail(
    `dist/manifest.json minimum_chrome_version must be ${expectedMinimumChromeVersion}; found ${String(manifest.minimum_chrome_version)}.`,
  );
}

for (const entry of [
  "src/editor/index.html",
  "src/offscreen/index.html",
  "src/video-result/index.html",
  "src/video-editor/index.html",
]) {
  if (!existsSync(join(distDir, entry))) {
    fail(`Built extension is missing required extension entry: ${entry}`);
  }
}

const expectedNoticeFiles = new Map([
  ["licenses/LICENSE.txt", readFileSync(join(process.cwd(), "LICENSE"), "utf8")],
  [
    "licenses/THIRD_PARTY_LICENSES.txt",
    generateThirdPartyNotice(process.cwd()).text,
  ],
]);

for (const [relativePath, expectedContent] of expectedNoticeFiles) {
  const absolutePath = join(distDir, relativePath);
  if (!existsSync(absolutePath)) {
    fail(`Built extension is missing required release notice: ${relativePath}`);
  }
  if (readFileSync(absolutePath, "utf8") !== expectedContent) {
    fail(`Built extension release notice is stale or incomplete: ${relativePath}`);
  }
}

for (const key of [
  "content_scripts",
  "host_permissions",
  "options_page",
  "optional_host_permissions",
]) {
  if (Object.hasOwn(manifest, key)) {
    fail(`dist/manifest.json should not define ${key}.`);
  }
}

const resources = manifest.web_accessible_resources;
const contentScriptEntry = "src/content/index.js";

if (Array.isArray(resources)) {
  const staticUrlResource = resources.find(
    (resource) =>
      typeof resource === "object" &&
      resource !== null &&
      resource.use_dynamic_url !== true,
  );

  if (staticUrlResource) {
    fail("dist/manifest.json web_accessible_resources must use dynamic URLs.");
  }
}

const hasContentScriptEntry =
  Array.isArray(resources) &&
  resources.some(
    (resource) =>
      typeof resource === "object" &&
      resource !== null &&
      Array.isArray(resource.resources) &&
      resource.resources.includes(contentScriptEntry),
  );

if (!hasContentScriptEntry || !existsSync(join(distDir, contentScriptEntry))) {
  fail("dist must contain the self-contained on-demand content script entry.");
}

console.log("Built extension artifact checks passed.");
