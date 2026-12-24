import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
export const REQUIRED_NODE_VERSION = "24.18.0";
export const REQUIRED_NPM_VERSION = "11.11.1";

export function validateToolchain({ actualNode, actualNpm, expectedNode, expectedNpm }) {
  const errors = [];

  if (actualNode !== expectedNode) {
    errors.push(`Node.js ${expectedNode} is required; found ${actualNode}.`);
  }
  if (actualNpm !== expectedNpm) {
    errors.push(`npm ${expectedNpm} is required; found ${actualNpm}.`);
  }

  return errors;
}

export function readExpectedToolchain(rootDir = repoRoot) {
  const packageJson = JSON.parse(readFileSync(resolve(rootDir, "package.json"), "utf8"));
  const expectedNode = readFileSync(resolve(rootDir, ".nvmrc"), "utf8").trim();
  const packageManagerMatch = /^npm@(.+)$/.exec(packageJson.packageManager ?? "");

  if (!packageManagerMatch) {
    throw new Error('package.json packageManager must use the exact form "npm@X.Y.Z".');
  }
  if (expectedNode !== REQUIRED_NODE_VERSION) {
    throw new Error(`.nvmrc must pin Node.js ${REQUIRED_NODE_VERSION}; found ${expectedNode}.`);
  }
  if (packageManagerMatch[1] !== REQUIRED_NPM_VERSION) {
    throw new Error(
      `package.json packageManager must pin npm@${REQUIRED_NPM_VERSION}; found ${packageJson.packageManager}.`,
    );
  }
  if (packageJson.engines?.node !== expectedNode) {
    throw new Error(`package.json engines.node must equal .nvmrc (${expectedNode}).`);
  }
  if (packageJson.engines?.npm !== packageManagerMatch[1]) {
    throw new Error(`package.json engines.npm must equal packageManager (${packageManagerMatch[1]}).`);
  }

  return { expectedNode, expectedNpm: packageManagerMatch[1] };
}

function readActualNpmVersion() {
  return execFileSync("npm", ["--version"], { encoding: "utf8" }).trim();
}

function main() {
  const allowLocal = process.env.ALLOW_LOCAL_TOOLCHAIN === "true" || process.argv.includes("--allow-local");
  const expected = readExpectedToolchain();
  const actual = {
    actualNode: process.versions.node,
    actualNpm: readActualNpmVersion(),
  };
  const errors = validateToolchain({ ...actual, ...expected });

  if (errors.length > 0) {
    if (allowLocal) {
      for (const error of errors) console.warn(`[toolchain] WARNING (bypassed locally): ${error}`);
      console.log(`[toolchain] Running with local Node.js ${actual.actualNode} and npm ${actual.actualNpm}.`);
      return;
    }
    for (const error of errors) console.error(`[toolchain] ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log(`[toolchain] Node.js ${actual.actualNode} and npm ${actual.actualNpm} match the release toolchain.`);
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
