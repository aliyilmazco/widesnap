import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMap, isScalar, parseDocument } from "yaml";

const scriptPath = fileURLToPath(import.meta.url);
const repoRoot = resolve(dirname(scriptPath), "..");
const ACTION_PINS = {
  checkout: "actions/checkout@de0fac2e4500dabe0009e67214ff5f5447ce83dd",
  setupNode: "actions/setup-node@48b55a011bda9f5d6aeb4c2d9c7362e8dae4041e",
  uploadArtifact: "actions/upload-artifact@b7c566a772e6b6bfb58ed0dc250532a479d7789f",
  downloadArtifact: "actions/download-artifact@37930b1c2abaa49bbe596cd826c3c89aef350131",
  githubRelease: "softprops/action-gh-release@3d0d9888cb7fd7b750713d6e236d1fcb99157228",
};
const PLAYWRIGHT_FAILURE_ARTIFACT_WITH = {
  name: "widesnap-playwright-${{ github.workflow }}-${{ github.run_id }}-${{ github.run_attempt }}",
  path: "coverage/playwright-results",
  "if-no-files-found": "ignore",
  "retention-days": 7,
};
const PUBLISH_CHECKSUM_COMMAND = "sha256sum --check widesnap-*.zip.sha256";
const RELEASE_ARTIFACT_NAME_SCRIPT = `if [[ "\${GITHUB_REF_TYPE}" == "tag" ]]; then
  artifact_name="widesnap-\${GITHUB_REF_NAME}"
else
  artifact_name="widesnap-manual-\${GITHUB_RUN_ID}"
fi
echo "name=\${artifact_name}" >> "\${GITHUB_OUTPUT}"
`;
const EXPECTED_RELEASE_VALIDATION_JOB = {
  "runs-on": "ubuntu-latest",
  "timeout-minutes": 45,
  steps: [
    {
      name: "Check out repository",
      uses: ACTION_PINS.checkout,
      with: { "persist-credentials": false },
    },
    {
      name: "Set up Node.js",
      uses: ACTION_PINS.setupNode,
      with: { "node-version-file": ".nvmrc", cache: "npm" },
    },
    {
      name: "Install pinned npm",
      run: "npm install --global npm@11.11.1",
    },
    {
      name: "Verify release toolchain",
      run: "npm run toolchain:check",
    },
    {
      name: "Install dependencies without lifecycle scripts",
      run: "npm ci --ignore-scripts",
    },
    {
      name: "Install Playwright Chromium",
      run: "npx playwright install --with-deps chromium",
    },
    {
      name: "Run release validation",
      run: "npm run release:check",
    },
    {
      name: "Upload Playwright failure artifacts",
      if: "failure()",
      uses: ACTION_PINS.uploadArtifact,
      with: PLAYWRIGHT_FAILURE_ARTIFACT_WITH,
    },
    {
      name: "Resolve artifact name",
      id: "artifact",
      shell: "bash",
      run: RELEASE_ARTIFACT_NAME_SCRIPT,
    },
    {
      name: "Package deterministic extension bundle",
      run: 'npm run package:extension -- --output "${{ steps.artifact.outputs.name }}.zip"',
    },
    {
      name: "Upload validated release artifact",
      uses: ACTION_PINS.uploadArtifact,
      with: {
        name: "widesnap-bundle-${{ github.run_id }}",
        path: "${{ steps.artifact.outputs.name }}.zip\n${{ steps.artifact.outputs.name }}.zip.sha256\n",
        "if-no-files-found": "error",
        "retention-days": 14,
      },
    },
  ],
};
const EXPECTED_CI_VALIDATION_JOB = {
  "runs-on": "ubuntu-latest",
  "timeout-minutes": 45,
  steps: EXPECTED_RELEASE_VALIDATION_JOB.steps.slice(0, 8),
};

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function sorted(values) {
  return [...values].sort((left, right) => left.localeCompare(right, "en"));
}

function sameValues(actual, expected) {
  return JSON.stringify(sorted(actual)) === JSON.stringify(sorted(expected));
}

function sameValue(actual, expected) {
  if (Array.isArray(actual) || Array.isArray(expected)) {
    return (
      Array.isArray(actual) &&
      Array.isArray(expected) &&
      actual.length === expected.length &&
      actual.every((value, index) => sameValue(value, expected[index]))
    );
  }
  if (isRecord(actual) || isRecord(expected)) {
    if (!isRecord(actual) || !isRecord(expected)) return false;
    const actualKeys = sorted(Object.keys(actual));
    const expectedKeys = sorted(Object.keys(expected));
    return (
      JSON.stringify(actualKeys) === JSON.stringify(expectedKeys) &&
      actualKeys.every((key) => sameValue(actual[key], expected[key]))
    );
  }
  return Object.is(actual, expected);
}

function sameRecord(actual, expected) {
  return isRecord(actual) && isRecord(expected) && sameValue(actual, expected);
}

function hasOnlyKeys(value, allowedKeys) {
  return isRecord(value) && Object.keys(value).every((key) => allowedKeys.includes(key));
}

function parseWorkflow(name, source, errors) {
  let document;
  try {
    document = parseDocument(source, {
      merge: false,
      prettyErrors: false,
      strict: true,
      uniqueKeys: true,
    });
  } catch (error) {
    errors.push(`${name} workflow must be valid YAML: ${error.message}`);
    return null;
  }

  if (document.errors.length > 0) {
    errors.push(
      `${name} workflow must be valid YAML with unique keys: ${document.errors
        .map((error) => error.message.split("\n", 1)[0])
        .join("; ")}.`,
    );
    return null;
  }
  if (!isMap(document.contents)) {
    errors.push(`${name} workflow root must be a YAML mapping.`);
    return null;
  }

  try {
    const value = document.toJS({ maxAliasCount: 0 });
    if (!isRecord(value)) {
      errors.push(`${name} workflow root must be a YAML mapping.`);
      return null;
    }
    return { document, value };
  } catch (error) {
    errors.push(`${name} workflow must not use YAML aliases: ${error.message}`);
    return null;
  }
}

function workflowJobs(workflow) {
  return isRecord(workflow.jobs) ? workflow.jobs : {};
}

function jobSteps(job) {
  return isRecord(job) && Array.isArray(job.steps) ? job.steps : [];
}

function workflowStepEntries(workflow) {
  return Object.entries(workflowJobs(workflow)).flatMap(([jobName, job]) =>
    jobSteps(job).map((step, index) => ({ index, jobName, step })),
  );
}

function actionReferences(workflow) {
  return workflowStepEntries(workflow)
    .map(({ step }) => (isRecord(step) ? step.uses : undefined))
    .filter((uses) => typeof uses === "string");
}

function validatePermissionValue(name, permissions, errors) {
  if (typeof permissions === "string") {
    const broad = permissions === "read-all" || permissions === "write-all";
    errors.push(
      `${name} workflow permissions must use an explicit least-privilege mapping; found ${
        broad ? `broad ${permissions}` : `scalar ${permissions}`
      }.`,
    );
    return;
  }
  if (!isRecord(permissions)) return;

  for (const [permission, access] of Object.entries(permissions)) {
    if (!["read", "write", "none"].includes(access)) {
      errors.push(`${name} workflow permission ${permission} has unsupported access ${access}.`);
    }
  }
}

function validatePlaywrightFailureArtifactStep(name, workflow, expectedJobName, errors) {
  const matches = workflowStepEntries(workflow).filter(
    ({ step }) => isRecord(step) && step.name === "Upload Playwright failure artifacts",
  );
  if (matches.length !== 1) {
    errors.push(`${name} workflow must contain exactly one Playwright failure artifact step.`);
    return;
  }

  const match = matches[0];
  const { step } = match;
  if (step.if !== "failure()") {
    errors.push(`${name} Playwright diagnostics must upload only on failure.`);
  }
  if (step.uses !== ACTION_PINS.uploadArtifact) {
    errors.push(`${name} Playwright diagnostics must use the pinned upload-artifact action.`);
  }
  if (!sameRecord(step.with, PLAYWRIGHT_FAILURE_ARTIFACT_WITH)) {
    errors.push(
      `${name} Playwright diagnostics must use the approved name, path, missing-file policy, and 7-day retention.`,
    );
  }
  if (!hasOnlyKeys(step, ["name", "if", "uses", "with"])) {
    errors.push(`${name} Playwright diagnostics must not override its shell or execution context.`);
  }

  const validationJob = workflowJobs(workflow)[expectedJobName];
  const releaseValidationIndex = jobSteps(validationJob).findIndex(
    (candidate) => isRecord(candidate) && candidate.run === "npm run release:check",
  );
  if (
    match.jobName !== expectedJobName ||
    releaseValidationIndex === -1 ||
    match.index <= releaseValidationIndex
  ) {
    errors.push(`${name} Playwright diagnostics must run after release validation.`);
  }
  if (name === "release" && match.jobName !== "validate-and-package") {
    errors.push("Release Playwright diagnostics must remain in the read-only validation job.");
  }
}

function validateCommonWorkflow(name, workflow, expectedActions, validationJobName, errors) {
  const jobs = workflowJobs(workflow);
  const validationJob = jobs[validationJobName];
  if (!isRecord(validationJob)) {
    errors.push(`${name} workflow is missing its ${validationJobName} validation job.`);
    return;
  }

  const references = actionReferences(workflow);
  if (!sameValues(references, expectedActions)) {
    errors.push(
      `${name} workflow actions must use the verified full-SHA allowlist; found ${references.join(", ")}.`,
    );
  }

  const checkoutSteps = workflowStepEntries(workflow).filter(
    ({ step }) => isRecord(step) && step.uses === ACTION_PINS.checkout,
  );
  if (
    checkoutSteps.length === 0 ||
    checkoutSteps.some(
      ({ step }) => !isRecord(step.with) || step.with["persist-credentials"] !== false,
    )
  ) {
    errors.push(`${name} checkout steps must set persist-credentials to false.`);
  }

  const steps = jobSteps(validationJob);
  const setupNodeSteps = steps.filter(
    (step) => isRecord(step) && step.uses === ACTION_PINS.setupNode,
  );
  if (
    setupNodeSteps.length !== 1 ||
    !isRecord(setupNodeSteps[0].with) ||
    setupNodeSteps[0].with["node-version-file"] !== ".nvmrc"
  ) {
    errors.push(`${name} workflow must load the pinned Node.js version from .nvmrc.`);
  }

  const runCommands = steps
    .map((step) => (isRecord(step) ? step.run : undefined))
    .filter((run) => typeof run === "string");
  if (!runCommands.includes("npm install --global npm@11.11.1")) {
    errors.push(`${name} workflow must install the pinned npm 11.11.1 release toolchain.`);
  }
  if (!runCommands.includes("npm ci --ignore-scripts")) {
    errors.push(`${name} workflow must install dependencies without lifecycle scripts.`);
  }
  if (!runCommands.includes("npm run release:check")) {
    errors.push(`${name} workflow must run the complete release validation gate.`);
  }

  validatePlaywrightFailureArtifactStep(name, workflow, validationJobName, errors);
}

function validateCiWorkflow(workflow, errors) {
  if (!sameValues(Object.keys(workflow), ["name", "on", "permissions", "jobs"])) {
    errors.push("CI workflow may only contain the approved root fields.");
  }
  validatePermissionValue("CI", workflow.permissions, errors);
  if (!sameRecord(workflow.permissions, { contents: "read" })) {
    errors.push("CI workflow must default to exactly contents: read.");
  }
  if (workflow.defaults !== undefined) {
    errors.push("CI workflow must not declare shell or working-directory defaults.");
  }
  if (workflow.env !== undefined) {
    errors.push("CI workflow must not declare inherited environment variables.");
  }

  const jobs = workflowJobs(workflow);
  if (!sameValues(Object.keys(jobs), ["test-and-build"])) {
    errors.push("CI workflow must contain exactly the test-and-build job.");
  }
  if (!sameRecord(jobs["test-and-build"], EXPECTED_CI_VALIDATION_JOB)) {
    errors.push(
      "CI validation must use the exact approved runner, checkout, toolchain, test, and failure-artifact steps.",
    );
  }
  if (Object.values(jobs).some((job) => isRecord(job) && job.permissions !== undefined)) {
    errors.push("CI jobs must not declare additional permissions.");
  }

  validateCommonWorkflow(
    "CI",
    workflow,
    [ACTION_PINS.checkout, ACTION_PINS.setupNode, ACTION_PINS.uploadArtifact],
    "test-and-build",
    errors,
  );
}

function validatePublishJob(job, document, errors) {
  if (!isRecord(job)) {
    errors.push("Release workflow must contain a publish-release job.");
    return;
  }
  if (
    !hasOnlyKeys(job, ["if", "needs", "runs-on", "permissions", "steps"]) ||
    Object.keys(job).length !== 5
  ) {
    errors.push("Release publishing job may only use the approved execution fields and no defaults.");
  }
  if (
    job.if !==
    "github.event_name == 'push' && github.ref_type == 'tag' && startsWith(github.ref_name, 'v')"
  ) {
    errors.push("Release publishing must be restricted to pushed v-prefixed tag refs.");
  }
  if (job.needs !== "validate-and-package") {
    errors.push("Release publishing must depend on successful validation and packaging.");
  }
  if (job["runs-on"] !== "ubuntu-latest") {
    errors.push("Release publishing must run only on the approved ubuntu-latest runner.");
  }
  if (!sameRecord(job.permissions, { contents: "write" })) {
    errors.push("Only the release publishing job may receive exactly contents: write.");
  }

  const steps = jobSteps(job);
  const expectedNames = [
    "Download validated release artifact",
    "Verify release artifact checksum",
    "Create GitHub Release",
  ];
  if (
    steps.length !== expectedNames.length ||
    steps.some((step, index) => !isRecord(step) || step.name !== expectedNames[index])
  ) {
    errors.push(
      "Release publishing must contain exactly the approved download, checksum, and release steps.",
    );
    return;
  }

  const [downloadStep, checksumStep, releaseStep] = steps;
  if (
    !hasOnlyKeys(downloadStep, ["name", "uses", "with"]) ||
    downloadStep.uses !== ACTION_PINS.downloadArtifact ||
    !sameRecord(downloadStep.with, {
      name: "widesnap-bundle-${{ github.run_id }}",
      path: "release-artifacts",
    })
  ) {
    errors.push(
      "Release publishing must download only the validated artifact into release-artifacts.",
    );
  }

  const checksumRunNode = document.getIn(
    ["jobs", "publish-release", "steps", 1, "run"],
    true,
  );
  if (
    !hasOnlyKeys(checksumStep, ["name", "working-directory", "run"]) ||
    checksumStep["working-directory"] !== "release-artifacts" ||
    checksumStep.run !== PUBLISH_CHECKSUM_COMMAND ||
    !isScalar(checksumRunNode) ||
    checksumRunNode.type !== "PLAIN"
  ) {
    errors.push(
      "Release publishing may only execute the exact checksum command in release-artifacts with the default shell.",
    );
  }

  if (
    !hasOnlyKeys(releaseStep, ["name", "uses", "with"]) ||
    releaseStep.uses !== ACTION_PINS.githubRelease ||
    !sameRecord(releaseStep.with, {
      files: "release-artifacts/widesnap-*.zip\nrelease-artifacts/widesnap-*.zip.sha256\n",
      fail_on_unmatched_files: true,
      generate_release_notes: true,
    })
  ) {
    errors.push("Release publishing must create a release only from the validated ZIP and checksum.");
  }
}

function validateReleaseValidationJob(job, errors) {
  if (!sameRecord(job, EXPECTED_RELEASE_VALIDATION_JOB)) {
    errors.push(
      "Release validation and packaging must use the exact approved runner, checkout, toolchain, validation, package, checksum, and artifact-upload steps.",
    );
  }
}

function validateReleaseWorkflow(workflow, document, errors) {
  if (
    !sameValues(Object.keys(workflow), [
      "name",
      "on",
      "permissions",
      "concurrency",
      "jobs",
    ])
  ) {
    errors.push("Release workflow may only contain the approved root fields.");
  }
  validatePermissionValue("release", workflow.permissions, errors);
  if (!sameRecord(workflow.permissions, { contents: "read" })) {
    errors.push("Release workflow must default to exactly contents: read.");
  }
  if (workflow.defaults !== undefined) {
    errors.push("Release workflow must not declare shell or working-directory defaults.");
  }
  if (workflow.env !== undefined) {
    errors.push("Release workflow must not declare environment variables inherited by publishing.");
  }

  const jobs = workflowJobs(workflow);
  if (!sameValues(Object.keys(jobs), ["validate-and-package", "publish-release"])) {
    errors.push("Release workflow must separate validate-and-package and publish-release jobs.");
  }

  const validationJob = jobs["validate-and-package"];
  validateReleaseValidationJob(validationJob, errors);
  if (isRecord(validationJob) && validationJob.permissions !== undefined) {
    errors.push(
      "Release validation and packaging must inherit the read-only default and declare no job-level permissions.",
    );
  }

  const publishJob = jobs["publish-release"];
  if (isRecord(publishJob)) validatePermissionValue("release", publishJob.permissions, errors);
  validatePublishJob(publishJob, document, errors);

  validateCommonWorkflow(
    "release",
    workflow,
    [
      ACTION_PINS.checkout,
      ACTION_PINS.setupNode,
      ACTION_PINS.uploadArtifact,
      ACTION_PINS.uploadArtifact,
      ACTION_PINS.downloadArtifact,
      ACTION_PINS.githubRelease,
    ],
    "validate-and-package",
    errors,
  );
}

export function validateWorkflowSecurity({ ciWorkflow, releaseWorkflow }) {
  const errors = [];
  const parsedCi = parseWorkflow("CI", ciWorkflow, errors);
  const parsedRelease = parseWorkflow("release", releaseWorkflow, errors);

  if (parsedCi) validateCiWorkflow(parsedCi.value, errors);
  if (parsedRelease) {
    validateReleaseWorkflow(parsedRelease.value, parsedRelease.document, errors);
  }
  return errors;
}

function main() {
  const errors = validateWorkflowSecurity({
    ciWorkflow: readFileSync(resolve(repoRoot, ".github", "workflows", "ci.yml"), "utf8"),
    releaseWorkflow: readFileSync(
      resolve(repoRoot, ".github", "workflows", "release.yml"),
      "utf8",
    ),
  });

  if (errors.length > 0) {
    for (const error of errors) console.error(`[workflow-security] ${error}`);
    process.exitCode = 1;
    return;
  }

  console.log("[workflow-security] Workflow permissions, trust split, and action pins are valid.");
}

if (resolve(process.argv[1] ?? "") === scriptPath) {
  main();
}
