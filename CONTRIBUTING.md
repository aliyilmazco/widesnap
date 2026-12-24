# Contributing

Thanks for contributing to WideSnap.

## Before You Start

- Read the [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md).
- Search existing issues and pull requests before opening a new one.
- Keep changes scoped. Small, reviewable pull requests are preferred.

## Development Setup

1. Install Node.js `24.18.0` and npm `11.11.1`. The exact versions are recorded in `.nvmrc` and `package.json`.
2. Install dependencies:

```bash
npm ci
npx playwright install chromium
```

3. Run validation before sending a pull request:

```bash
npm run release:check
```

4. Load the generated `dist` directory as an unpacked extension in Chrome for manual verification.

For a focused browser-test run:

```bash
npm run test:e2e
```

The `pretest:e2e` hook rebuilds the production extension before Playwright loads `dist`.

The capture E2E tests add host access only to a disposable copy of `dist`, because a popup page opened by automation cannot receive the `activeTab` grant produced by a real toolbar click. The production manifest and release artifact are not modified.

Run `npm run toolchain:check` if the release gate reports a Node.js or npm mismatch. Workflow changes should run `npm run workflow:check`; store-listing changes should run `npm run store:check`; dependency changes should run `npm run notices:check` and `npm run deps:check`.

## Contribution Guidelines

- Use TypeScript and existing project conventions.
- Prefer focused changes over broad refactors.
- Add or update tests for behavior changes.
- Do not commit generated artifacts unless maintainers explicitly ask for them.
- Document user-facing changes in the pull request description.

## Pull Request Checklist

- The branch is up to date with the target base branch.
- `npm run release:check` passes locally.
- New behavior is covered by tests or explained if not practical.
- UI changes include a brief manual test note.

## Reporting Bugs

Use the bug report issue template and include:

- browser version
- operating system
- steps to reproduce
- expected result
- actual result
- console errors or screenshots when useful

## Feature Requests

Use the feature request issue template and explain:

- the problem being solved
- the proposed workflow
- expected user benefit
- relevant constraints or tradeoffs

## Security

Please do not open public issues for vulnerabilities. Follow the process in [`SECURITY.md`](SECURITY.md).
