import { existsSync, readFileSync } from "node:fs";
import { dirname, join, normalize, relative, sep } from "node:path";

const distDir = join(process.cwd(), "dist");
const manifestPath = join(distDir, "manifest.json");
const localePath = join(distDir, "_locales", "en", "messages.json");
const expectedPermissions = ["activeTab", "downloads", "scripting", "storage", "unlimitedStorage"];
const expectedOptionalPermissions = ["offscreen", "tabCapture"];

function fail(message) {
  console.error(message);
  process.exit(1);
}

function assertFile(path, label = path) {
  if (!existsSync(path)) {
    fail(`${label} is missing.`);
  }
}

function readJson(path, label) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    fail(`${label} is not valid JSON: ${message}`);
  }
}

function assertDistRelativePath(relativePath, label) {
  if (typeof relativePath !== "string" || relativePath.trim().length === 0) {
    fail(`${label} path is missing.`);
  }

  const normalized = normalize(relativePath.replace(/^\/+/, ""));

  if (normalized.startsWith("..") || normalized.split(sep).includes("..")) {
    fail(`${label} resolves outside dist: ${relativePath}`);
  }

  assertFile(join(distDir, normalized), `${label} (${relativePath})`);
}

function collectHtmlAssetReferences(html) {
  const references = [];
  const patterns = [
    /<script\b[^>]*\bsrc=["']([^"']+)["'][^>]*>/g,
    /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*>/g,
  ];

  for (const pattern of patterns) {
    for (const match of html.matchAll(pattern)) {
      references.push(match[1]);
    }
  }

  return references;
}

function smokeHtmlEntry(relativePath, label) {
  const htmlPath = join(distDir, relativePath);
  assertFile(htmlPath, label);

  const html = readFileSync(htmlPath, "utf8");
  const references = collectHtmlAssetReferences(html);

  if (references.length === 0) {
    fail(`${label} does not reference any built script or stylesheet assets.`);
  }

  for (const reference of references) {
    if (/^[a-z]+:\/\//i.test(reference)) {
      fail(`${label} references a remote asset: ${reference}`);
    }

    const assetPath = reference.startsWith("/")
      ? reference
      : join(dirname(relativePath), reference);

    assertDistRelativePath(assetPath, `${label} asset`);
  }
}

assertFile(manifestPath, "dist manifest");
assertFile(localePath, "English locale messages");

const manifest = readJson(manifestPath, "dist manifest");
const localeMessages = readJson(localePath, "English locale messages");
const actualPermissions = [...(manifest.permissions ?? [])].sort();

if (manifest.manifest_version !== 3) {
  fail("dist manifest must be Manifest V3.");
}
if (JSON.stringify(actualPermissions) !== JSON.stringify([...expectedPermissions].sort())) {
  fail(
    `dist manifest permissions must be exactly ${expectedPermissions.join(", ")}; found ${actualPermissions.join(", ")}.`,
  );
}
const actualOptionalPermissions = [...(manifest.optional_permissions ?? [])].sort();
if (JSON.stringify(actualOptionalPermissions) !== JSON.stringify([...expectedOptionalPermissions].sort())) {
  fail(
    `dist manifest optional_permissions must be exactly ${expectedOptionalPermissions.join(", ")}; found ${actualOptionalPermissions.join(", ")}.`,
  );
}
if (manifest.incognito !== "not_allowed") {
  fail('dist manifest must set incognito to "not_allowed".');
}
if (manifest.minimum_chrome_version !== "130") {
  fail(
    `dist manifest minimum_chrome_version must be 130; found ${String(manifest.minimum_chrome_version)}.`,
  );
}

for (const key of [
  "content_scripts",
  "host_permissions",
  "options_page",
  "optional_host_permissions",
]) {
  if (Object.hasOwn(manifest, key)) {
    fail(`dist manifest should not define ${key}.`);
  }
}

if (!manifest.background?.service_worker) {
  fail("dist manifest is missing background.service_worker.");
}

assertDistRelativePath(manifest.background.service_worker, "service worker");
assertDistRelativePath(manifest.action?.default_popup ?? "", "default popup");

for (const [size, iconPath] of Object.entries(manifest.icons ?? {})) {
  assertDistRelativePath(iconPath, `manifest icon ${size}`);
}

for (const [size, iconPath] of Object.entries(manifest.action?.default_icon ?? {})) {
  assertDistRelativePath(iconPath, `action icon ${size}`);
}

assertDistRelativePath("licenses/LICENSE.txt", "project license");
assertDistRelativePath("licenses/THIRD_PARTY_LICENSES.txt", "third-party licenses");

for (const match of JSON.stringify(manifest).matchAll(/__MSG_(\w+)__/g)) {
  const key = match[1];
  if (typeof localeMessages[key]?.message !== "string" || localeMessages[key].message.length === 0) {
    fail(`manifest references missing locale message: ${key}`);
  }
}

const resources = manifest.web_accessible_resources;
if (Array.isArray(resources)) {
  for (const [index, resource] of resources.entries()) {
    if (!resource || typeof resource !== "object") {
      fail(`web_accessible_resources[${index}] is not an object.`);
    }

    if (resource.use_dynamic_url !== true) {
      fail(`web_accessible_resources[${index}] must use dynamic URLs.`);
    }

    for (const resourcePath of resource.resources ?? []) {
      assertDistRelativePath(resourcePath, `web accessible resource ${index}`);
    }
  }
}

smokeHtmlEntry(manifest.action.default_popup, "popup HTML");
smokeHtmlEntry("src/editor/index.html", "editor HTML");
smokeHtmlEntry("src/offscreen/index.html", "offscreen video HTML");
smokeHtmlEntry("src/video-result/index.html", "video result HTML");
smokeHtmlEntry("src/video-editor/index.html", "video editor HTML");

console.log(`Built extension smoke checks passed for ${relative(process.cwd(), distDir)}.`);
