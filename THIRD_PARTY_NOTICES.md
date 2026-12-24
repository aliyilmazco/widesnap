# Third-Party Notices

WideSnap depends on third-party open source packages.

The release build generates complete license and notice text from the production dependency graph in `package-lock.json`. The packaged extension includes:

- `licenses/LICENSE.txt`: the WideSnap MIT license
- `licenses/THIRD_PARTY_LICENSES.txt`: deterministic license and notice text for installed production dependencies, including optional production dependencies

Run the read-only notice validation before release:

```bash
npm run notices:check
```

`npm run build` writes the two release files into `dist/licenses/`; the artifact checks reject a bundle that omits either file or contains notice text that no longer matches the project license and production dependency graph. Dependency changes must update `package-lock.json` and pass both `npm run notices:check` and `npm run deps:check`.

Primary runtime libraries include React, React DOM, Konva, React Konva, and jsPDF. `package-lock.json` is the authoritative dependency and license-metadata snapshot for a given build.
