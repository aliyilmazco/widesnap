# Third-Party Notices

WideSnap depends on third-party open source packages.

The release build generates complete license and notice text from the production dependency graph in `package-lock.json`. The packaged extension includes:

- `licenses/LICENSE.txt`: the WideSnap MIT license
- `licenses/THIRD_PARTY_LICENSES.txt`: deterministic license and notice text for installed production dependencies, including optional production dependencies, followed by the icon artwork notice below

Run the read-only notice validation before release:

```bash
npm run notices:check
```

`npm run build` writes the two release files into `dist/licenses/`; the artifact checks reject a bundle that omits either file or contains notice text that no longer matches the project license and production dependency graph. Dependency changes must update `package-lock.json` and pass both `npm run notices:check` and `npm run deps:check`.

Primary runtime libraries include React, React DOM, Konva, React Konva, and jsPDF. `package-lock.json` is the authoritative dependency and license-metadata snapshot for a given build.

## Icon artwork

Some inline SVG icons in `src/` use path data from [Feather](https://github.com/feathericons/feather), distributed under the MIT License:

```text
The MIT License (MIT)

Copyright (c) 2013-2023 Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
