import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import {
  EXPECTED_SCREENSHOTS,
  validateReleaseDocs,
} from "./check-release-docs.mjs";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const STORE_LOCALES = ["tr", "es", "de", "fr", "pt_BR"];
const MAX_DECOMPRESSED_PNG_BYTES = 64 * 1024 * 1024;
const PNG_CHANNELS = new Map([
  [2, 3],
  [6, 4],
]);
const CRC32_TABLE = Uint32Array.from({ length: 256 }, (_, value) => {
  let crc = value;
  for (let bit = 0; bit < 8; bit += 1) {
    crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return crc >>> 0;
});

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function readPngMetadata(buffer) {
  if (
    !Buffer.isBuffer(buffer) ||
    buffer.length < 8 ||
    !buffer.subarray(0, 8).equals(PNG_SIGNATURE)
  ) {
    throw new Error("File is not a valid PNG.");
  }

  let offset = 8;
  let metadata = null;
  let hasIdat = false;
  let idatSequenceEnded = false;
  let hasIend = false;
  let hasPaletteChunk = false;
  let hasTransparencyChunk = false;
  const idatChunks = [];

  while (offset < buffer.length) {
    if (offset + 12 > buffer.length) {
      throw new Error("PNG contains a truncated chunk header or chunk bounds.");
    }

    const length = buffer.readUInt32BE(offset);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const chunkEnd = dataEnd + 4;
    if (chunkEnd > buffer.length) {
      throw new Error("PNG chunk length exceeds file bounds.");
    }

    const chunkType = buffer.toString("ascii", offset + 4, offset + 8);
    if (!/^[A-Za-z]{4}$/.test(chunkType)) {
      throw new Error("PNG contains an invalid chunk type.");
    }

    const expectedCrc = buffer.readUInt32BE(dataEnd);
    const actualCrc = crc32(buffer.subarray(offset + 4, dataEnd));
    if (actualCrc !== expectedCrc) {
      throw new Error(`PNG ${chunkType} chunk has an invalid CRC.`);
    }

    if (metadata === null && chunkType !== "IHDR") {
      throw new Error("PNG IHDR must be the first chunk.");
    }

    if (chunkType === "IHDR") {
      if (metadata !== null || offset !== 8 || length !== 13) {
        throw new Error("PNG must contain exactly one 13-byte IHDR as its first chunk.");
      }

      const width = buffer.readUInt32BE(dataStart);
      const height = buffer.readUInt32BE(dataStart + 4);
      const bitDepth = buffer[dataStart + 8];
      const colorType = buffer[dataStart + 9];
      const compressionMethod = buffer[dataStart + 10];
      const filterMethod = buffer[dataStart + 11];
      const interlaceMethod = buffer[dataStart + 12];
      if (width === 0 || height === 0) {
        throw new Error("PNG dimensions must be non-zero.");
      }
      if (bitDepth !== 8 || !PNG_CHANNELS.has(colorType)) {
        throw new Error("Store PNGs must be non-interlaced 8-bit RGB or RGBA images.");
      }
      if (compressionMethod !== 0 || filterMethod !== 0 || interlaceMethod !== 0) {
        throw new Error(
          "Store PNGs must use standard PNG compression/filtering and be non-interlaced.",
        );
      }
      metadata = { bitDepth, colorType, height, width };
    } else if (chunkType === "IDAT") {
      if (hasIend) throw new Error("PNG IDAT chunks must appear before IEND.");
      if (idatSequenceEnded) throw new Error("PNG IDAT chunks must be consecutive.");
      hasIdat = true;
      idatChunks.push(buffer.subarray(dataStart, dataEnd));
    } else if (chunkType === "IEND") {
      if (length !== 0) throw new Error("PNG IEND chunk must be empty.");
      if (!hasIdat) throw new Error("PNG must contain image data in at least one IDAT chunk.");
      hasIend = true;
      if (chunkEnd !== buffer.length) {
        throw new Error("PNG must not contain trailing data after IEND.");
      }
    } else {
      if (chunkType === "PLTE") {
        if (hasIdat) throw new Error("PNG PLTE chunk must appear before IDAT.");
        if (hasPaletteChunk) throw new Error("PNG must not contain duplicate PLTE chunks.");
        if (length === 0 || length > 768 || length % 3 !== 0) {
          throw new Error("PNG PLTE chunk must contain between 1 and 256 RGB entries.");
        }
        hasPaletteChunk = true;
      } else if (chunkType === "tRNS") {
        if (hasIdat) throw new Error("PNG tRNS chunk must appear before IDAT.");
        if (hasTransparencyChunk) throw new Error("PNG must not contain duplicate tRNS chunks.");
        if (metadata.colorType !== 2 || length !== 6) {
          throw new Error("PNG tRNS is only supported for an RGB transparency key.");
        }
        hasTransparencyChunk = true;
      } else if (chunkType[0] === chunkType[0].toUpperCase()) {
        throw new Error(`PNG contains unsupported critical chunk ${chunkType}.`);
      }
      if (chunkType[2] !== chunkType[2].toUpperCase()) {
        throw new Error(`PNG chunk ${chunkType} uses an invalid reserved-bit name.`);
      }
      if (hasIdat) idatSequenceEnded = true;
    }

    offset = chunkEnd;
    if (chunkType === "IEND") break;
  }

  if (metadata === null) throw new Error("PNG is missing its IHDR chunk.");
  if (!hasIend) throw new Error("PNG is missing its IEND chunk.");

  const channels = PNG_CHANNELS.get(metadata.colorType);
  const scanlineLength = 1 + metadata.width * channels;
  const expectedImageDataLength = scanlineLength * metadata.height;
  if (
    !Number.isSafeInteger(expectedImageDataLength) ||
    expectedImageDataLength > MAX_DECOMPRESSED_PNG_BYTES
  ) {
    throw new Error("PNG decompressed image data exceeds the store asset safety limit.");
  }

  const compressedImageData = Buffer.concat(idatChunks);
  let decompressed;
  try {
    decompressed = inflateSync(compressedImageData, {
      info: true,
      maxOutputLength: expectedImageDataLength + 1,
    });
  } catch {
    throw new Error("PNG compressed image data could not be decompressed safely.");
  }
  if (decompressed.engine.bytesWritten !== compressedImageData.length) {
    throw new Error("PNG IDAT contains trailing data after its compressed image stream.");
  }
  const imageData = decompressed.buffer;
  if (imageData.length !== expectedImageDataLength) {
    throw new Error(
      `PNG scanline data length must be ${expectedImageDataLength}; found ${imageData.length}.`,
    );
  }
  for (let row = 0; row < metadata.height; row += 1) {
    const filterType = imageData[row * scanlineLength];
    if (filterType > 4) {
      throw new Error(`PNG row ${row + 1} uses invalid filter type ${filterType}.`);
    }
  }

  return {
    ...metadata,
    hasAlpha: metadata.colorType === 6 || hasTransparencyChunk,
  };
}

function assertPng(path, { width, height, allowAlpha }) {
  if (!existsSync(path)) throw new Error(`Missing store asset: ${path}`);
  const metadata = readPngMetadata(readFileSync(path));

  if (metadata.width !== width || metadata.height !== height) {
    throw new Error(
      `${path} must be ${width}x${height}; found ${metadata.width}x${metadata.height}.`,
    );
  }
  if (metadata.bitDepth !== 8) {
    throw new Error(`${path} must use 8-bit PNG channels; found bit depth ${metadata.bitDepth}.`);
  }
  if (!allowAlpha && metadata.colorType !== 2) {
    throw new Error(`${path} must use 24-bit RGB PNG color; found color type ${metadata.colorType}.`);
  }
  if (!allowAlpha && metadata.hasAlpha) {
    throw new Error(`${path} must not contain alpha transparency.`);
  }
}

export function validateScreenshotDirectory(screenshotsDir) {
  const screenshots = readdirSync(screenshotsDir).sort((left, right) =>
    left.localeCompare(right, "en"),
  );
  if (JSON.stringify(screenshots) !== JSON.stringify(EXPECTED_SCREENSHOTS)) {
    throw new Error(
      `Store screenshot set must be exactly ${EXPECTED_SCREENSHOTS.join(", ")}; found ${screenshots.join(", ")}.`,
    );
  }
  for (const fileName of EXPECTED_SCREENSHOTS) {
    assertPng(resolve(screenshotsDir, fileName), {
      width: 1280,
      height: 800,
      allowAlpha: false,
    });
  }
}

export function extractShortDescriptions(englishListing, localizedListing) {
  const englishMatches = [...englishListing.matchAll(/^- Short description:\s*(.+)$/gm)];
  if (englishMatches.length !== 1) {
    throw new Error(
      `Locale en must contain exactly one short description; found ${englishMatches.length}.`,
    );
  }

  const localizedMatches = STORE_LOCALES.map((locale) => {
    const section = extractLocalizedSection(localizedListing, locale);
    const matches = [
      ...section.matchAll(/Short description:\s*\n\s*```text\s*\n([^\n]+)\n```/g),
    ];
    if (matches.length !== 1) {
      throw new Error(
        `Locale ${locale} must contain exactly one short description; found ${matches.length}.`,
      );
    }
    return matches[0][1].trim();
  });

  return [englishMatches[0][1].trim(), ...localizedMatches];
}

export function validateShortDescriptions(descriptions) {
  return descriptions
    .map((description) => ({ description, length: [...description].length }))
    .filter(({ length }) => length > 132);
}

function featureBullets(markdown) {
  return markdown
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("- "));
}

export function extractDetailedFeatureLists(englishListing, localizedListing) {
  const englishStart = englishListing.indexOf("## Detailed Description");
  const englishEnd = englishListing.indexOf("\n## ", englishStart + 1);
  if (englishStart === -1) {
    throw new Error("docs/store-listing.md is missing its detailed description.");
  }

  const lists = {
    en: featureBullets(englishListing.slice(
      englishStart,
      englishEnd === -1 ? englishListing.length : englishEnd,
    )),
  };

  for (const locale of STORE_LOCALES) {
    const section = extractLocalizedSection(localizedListing, locale);
    const description = /Detailed description:\s*\n\s*```text\s*\n([\s\S]*?)\n```/.exec(section);
    if (!description) throw new Error(`Locale ${locale} is missing its detailed description.`);
    lists[locale] = featureBullets(description[1]);
  }

  return lists;
}

export function validateDetailedFeatureCounts(featureLists, expectedCount = 12) {
  return Object.entries(featureLists)
    .filter(([, features]) => features.length !== expectedCount)
    .map(
      ([locale, features]) =>
        `${locale} detailed description must contain ${expectedCount} feature bullets; found ${features.length}.`,
    );
}

function extractLocalizedSection(localizedListing, locale) {
  const heading = new RegExp(`^## .+ \\(${locale.replace("_", "[_]")}\\)$`, "m");
  const match = heading.exec(localizedListing);
  if (!match) throw new Error(`docs/store-listing-localized.md is missing locale ${locale}.`);
  const sectionStart = match.index;
  const sectionEnd = localizedListing.indexOf("\n## ", sectionStart + 1);
  return localizedListing.slice(
    sectionStart,
    sectionEnd === -1 ? localizedListing.length : sectionEnd,
  );
}

function main() {
  const assetsDir = resolve(repoRoot, "docs", "store-assets");
  const screenshotsDir = resolve(assetsDir, "screenshots");

  assertPng(resolve(assetsDir, "store-icon-128x128.png"), {
    width: 128,
    height: 128,
    allowAlpha: true,
  });
  assertPng(resolve(assetsDir, "small-promo-440x280.png"), {
    width: 440,
    height: 280,
    allowAlpha: false,
  });
  assertPng(resolve(assetsDir, "marquee-promo-1400x560.png"), {
    width: 1400,
    height: 560,
    allowAlpha: false,
  });

  validateScreenshotDirectory(screenshotsDir);

  const englishListing = readFileSync(resolve(repoRoot, "docs", "store-listing.md"), "utf8");
  const localizedListing = readFileSync(
    resolve(repoRoot, "docs", "store-listing-localized.md"),
    "utf8",
  );
  const descriptions = extractShortDescriptions(englishListing, localizedListing);
  const overLimit = validateShortDescriptions(descriptions);
  if (overLimit.length > 0) {
    throw new Error(
      `Chrome Web Store short descriptions exceed 132 characters: ${overLimit
        .map(({ length }) => String(length))
        .join(", ")}.`,
    );
  }

  const featureErrors = validateDetailedFeatureCounts(
    extractDetailedFeatureLists(englishListing, localizedListing),
  );
  if (featureErrors.length > 0) {
    throw new Error(`Chrome Web Store detailed-description feature counts failed:\n${featureErrors.join("\n")}`);
  }

  const releaseDocErrors = validateReleaseDocs({
    manifest: JSON.parse(readFileSync(resolve(repoRoot, "manifest.json"), "utf8")),
    publishing: readFileSync(resolve(repoRoot, "PUBLISHING.md"), "utf8"),
    englishListing,
    assetReadme: readFileSync(resolve(assetsDir, "README.md"), "utf8"),
  });
  if (releaseDocErrors.length > 0) {
    throw new Error(`Release documentation parity failed:\n${releaseDocErrors.join("\n")}`);
  }

  console.log(
    "[store-assets] Store media, all 6 short-description limits, and all 6 detailed feature counts are valid; release permission, single-purpose, and screenshot references are aligned.",
  );
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
