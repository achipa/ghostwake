# Build, package, and test environment

## Prerequisites

- Git.
- Node.js `^20.19.0` or `>=22.12.0`. This is required by Vite 8 and its
  native Rolldown bindings.
- npm 10 or newer. Use the npm version bundled with the selected Node.js
  release when possible.
- Microsoft Edge for the default Playwright end-to-end suite. The tests use
  the installed `msedge` channel and do not download a Playwright browser by
  default.

The repository is currently validated with:

| Component | Version |
| --- | --- |
| Node.js | 26.12.1 |
| npm | 11.20.0 |
| TypeScript | 7.1.2 |
| Vite | 8.4.5 |
| Vitest | 4.1.12 |
| Playwright | 1.66.1 |
| Microsoft Edge | 159.0.4402.78 |

Dependency versions are resolved by `package-lock.json`. Do not replace
`npm ci` with `npm install` for a reproducible setup.

## Install

From the repository root:

```powershell
npm ci
```

This installs all root and workspace dependencies and links the
`@ghostwake/sim-core` and `@ghostwake/web-client` workspaces. The install does
not require global TypeScript, Vite, Vitest, or Playwright packages.

## Build and package

Run all checks and builds from the repository root.

```powershell
npm run typecheck
npm run build
npm run build:offline
```

`npm run build` emits:

- `packages/sim-core/dist` for the simulation TypeScript package.
- `packages/web-client/dist` for a normal multi-file Vite web deployment.

`npm run build:offline` emits
`packages/web-client/dist-offline/index.html`, a self-contained HTML file with
the JavaScript, CSS, and PixiJS star map art inlined. The hosted build emits the
map's WebP textures with the other Vite assets. Both builds retain the SVG map
as a fallback if WebGL is unavailable.

There is no dedicated release-packaging script. The workspace `npm pack`
tarballs contain package source, not the ignored `dist` build products, and
both packages are marked private. Use the `dist` directory for a normal web
deployment and the single `dist-offline/index.html` file for an offline
distribution. To inspect npm package contents without creating tarballs:

```powershell
npm pack --dry-run --workspace @ghostwake/sim-core
npm pack --dry-run --workspace @ghostwake/web-client
```

## Test

Run unit and component tests:

```powershell
npm test
```

Run the complete desktop and touch-emulated browser suite:

```powershell
npm run test:e2e
```

Playwright starts Vite on `127.0.0.1:5187` when no server is already available
there. The web workspace is invoked directly because npm 11 no longer forwards
the old nested `npm run dev -- --host ... --port ...` command reliably.

To test with Playwright's Chromium instead of Microsoft Edge, install that
browser once and select it in PowerShell:

```powershell
npx playwright install chromium
$env:PLAYTEST_BROWSER = "chromium"
npm run test:e2e
```

To test an already-running development server, set `PLAYTEST_URL`:

```powershell
$env:PLAYTEST_URL = "http://127.0.0.1:5187"
npm run test:e2e
```

When `PLAYTEST_URL` is set, Playwright does not start a web server.

## Validation baseline

The installed environment has passed:

- `npm run typecheck`
- `npm test` (75 passed, 2 skipped)
- `npm run build`
- `npm run build:offline`
- `npm run test:e2e` (26 passed across desktop and mobile projects)
- npm pack dry runs for both workspaces
