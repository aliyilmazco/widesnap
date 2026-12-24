import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { generateThirdPartyNotice } from "./generate-third-party-notices.mjs";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const licensesDir = resolve(repoRoot, "dist", "licenses");

mkdirSync(licensesDir, { recursive: true });
copyFileSync(resolve(repoRoot, "LICENSE"), resolve(licensesDir, "LICENSE.txt"));

const notices = generateThirdPartyNotice(repoRoot);
writeFileSync(resolve(licensesDir, "THIRD_PARTY_LICENSES.txt"), notices.text);

console.log(`[release-notices] Copied project license and ${notices.packageCount} third-party notices.`);
