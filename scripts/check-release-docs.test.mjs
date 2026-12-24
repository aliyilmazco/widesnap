import assert from "node:assert/strict";
import test from "node:test";
import {
  EXPECTED_SCREENSHOTS,
  OPTIONAL_PERMISSIONS,
  REQUIRED_PERMISSIONS,
  validateReleaseDocs,
} from "./check-release-docs.mjs";
import {
  extractDetailedFeatureLists,
  validateDetailedFeatureCounts,
} from "./check-store-assets.mjs";

const singlePurpose = "WideSnap captures screenshots and user-started videos locally.";
const screenshotList = EXPECTED_SCREENSHOTS.map((fileName) => `- \`${fileName}\``).join("\n");
const validPublishing = `
## Artifact Contract

- contain exactly these required permissions: ${REQUIRED_PERMISSIONS.map((value) => `\`${value}\``).join(", ")}
- contain exactly these optional permissions: ${OPTIONAL_PERMISSIONS.map((value) => `\`${value}\``).join(", ")}

### Single Purpose

\`\`\`text
${singlePurpose}
\`\`\`

### Permission Justifications

${screenshotList}
`;
const validEnglishListing = `
## Single Purpose

${singlePurpose}

## Detailed Description

${Array.from({ length: 12 }, (_, index) => `- English feature ${index + 1}`).join("\n")}

## Screenshot and Promo Asset Checklist

${screenshotList}
`;
const validAssetReadme = screenshotList;
const validManifest = {
  permissions: REQUIRED_PERMISSIONS,
  optional_permissions: OPTIONAL_PERMISSIONS,
};

test("release docs keep permissions, single purpose, and screenshots aligned", () => {
  assert.deepEqual(validateReleaseDocs({
    manifest: validManifest,
    publishing: validPublishing,
    englishListing: validEnglishListing,
    assetReadme: validAssetReadme,
  }), []);
});

test("release docs report permission, purpose, and screenshot drift", () => {
  const errors = validateReleaseDocs({
    manifest: validManifest,
    publishing: validPublishing
      .replace("`offscreen`, ", "")
      .replace(singlePurpose, "A different purpose."),
    englishListing: validEnglishListing.replace(
      EXPECTED_SCREENSHOTS[3],
      "screenshot-4-video-popup-1280x800.png",
    ),
    assetReadme: validAssetReadme,
  });

  assert.ok(errors.some((error) => error.includes("optional permissions")));
  assert.ok(errors.some((error) => error.includes("single-purpose")));
  assert.ok(errors.some((error) => error.includes("store-listing.md screenshot")));
});

function localizedListing(featureCounts) {
  return Object.entries(featureCounts).map(([locale, count]) => `
## Locale (${locale})

Detailed description:

\`\`\`text
${Array.from({ length: count }, (_, index) => `- ${locale} feature ${index + 1}`).join("\n")}
\`\`\`
`).join("\n");
}

test("detailed store listings require 12 feature bullets in all six locales", () => {
  const valid = extractDetailedFeatureLists(
    validEnglishListing,
    localizedListing({ tr: 12, es: 12, de: 12, fr: 12, pt_BR: 12 }),
  );
  assert.deepEqual(validateDetailedFeatureCounts(valid), []);

  const missingTurkishFeature = extractDetailedFeatureLists(
    validEnglishListing,
    localizedListing({ tr: 11, es: 12, de: 12, fr: 12, pt_BR: 12 }),
  );
  assert.deepEqual(validateDetailedFeatureCounts(missingTurkishFeature), [
    "tr detailed description must contain 12 feature bullets; found 11.",
  ]);
});
