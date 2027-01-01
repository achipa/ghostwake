# Ghostwake Tauri Windows prototype

This directory is a throwaway Windows compatibility check for Ghostwake. It is
not a release package. Saves, achievements, cloud sync, Steam overlay
integration, an Electron comparison, and release packaging are intentionally
out of scope.

The shell is a Tauri 2 application. Its `frontendDist` points at
`packages/web-client/dist`, so the existing production Vite build is embedded
from local assets without changing the web client or any root web build
commands. F11 is wired to a native fullscreen toggle with the stable Tauri
global-shortcut plugin.

## Build

A normal supported Windows build requires the Microsoft C++ Build Tools and
WebView2 Runtime in addition to Rust. From this directory, run:

```powershell
.\stage-release.ps1
```

The script runs the unchanged root `npm run build`, creates a release
executable, and stages these files in `dist-release`:

- `ghostwake-tauri-prototype.exe`
- `WebView2Loader.dll`
- `steam_api64.dll`

The release was measured on Windows with Rust 1.101.0, Tauri 2.13.1,
steamworks 0.13.1, and Edge/WebView2 159.0.4402.78. This machine had no Visual
Studio C++ tools, so the test build used per-user
`stable-x86_64-pc-windows-gnu` plus LLVM MinGW:

```powershell
cargo +stable-x86_64-pc-windows-gnu build --release --target x86_64-pc-windows-gnu
```

That GNU fallback is only a test-build workaround. A production Windows build
should use Tauri's normal MSVC toolchain.

## Evidence

### Measured in the release build

1. **Pixi/WebGL and gameplay**
   - WebView2 identified itself as Edge 159 and loaded the production build from
     `http://tauri.localhost/`.
   - The star map had `data-pixi="true"`, one visible Pixi canvas, and SVG
     fallback opacity `0`. It therefore ran through WebGL, not the SVG fallback.
   - Mission switching through the existing picker changed the URL to
     `?mission=we-are-not-alone` and loaded **We Are Not Alone**.
   - In **Dawn of Wormhole Travel**, the scanner was moved to Proxima b, moved
     to Earth, given the existing transmit order, and resolved. The playback
     reached tick 4 with the scanner at Earth and exposed **Continue**.

2. **Window and input**
   - The native window started in windowed mode.
   - Changing the browser window bounds from 1440 to 1100 CSS pixels produced a
     measured `1100x720` WebView viewport and `1101x721` outer size.
   - F11 changed the native window rect from `1454x998` to `4096x1152` and back.
     The dimensions reflect the physical virtual-display coordinate space on
     this multi-display host.
   - The shared ArrowDown timeline shortcut changed the position from 0 to 1;
     ArrowUp restored it. Existing keyboard behavior remains intact.

3. **Offline behavior and requests**
   - With Chromium CDP's offline emulation enabled, a full reload still loaded
     Pixi/WebGL from `http://tauri.localhost/`.
   - The request trace contained only the local Tauri origin: HTML, JavaScript,
     CSS, and the two WebP map assets. There were no external requests from the
     game.

4. **Size, startup, and memory**
   - Executable: 4,166,144 bytes (3.97 MiB).
   - `steam_api64.dll`: 317,080 bytes.
   - `WebView2Loader.dll`: 160,880 bytes.
   - Staged total: 4,644,104 bytes (4.43 MiB), measured by summing the three file
     lengths. This excludes WebView2 itself.
   - Startup: 807 ms, measured with `Stopwatch` from `Start-Process` until the
     CDP target reported a page title containing **Ghostwake**. This is one
     end-to-end path and includes Steam initialization, WebView2 creation, and
     document readiness.
   - Memory: 591.15 MiB working set across the complete process tree (the Tauri
     process plus six WebView2 child processes), measured after the Resolve flow
     by recursively following `Win32_Process.ParentProcessId` and summing
     `WorkingSetSize`.

5. **Steam**
   - Steam was running and signed in. `Client::init_app(480)` succeeded.
   - The current user's Steam identity object was returned and
     `user.logged_on()` was true.
   - The prototype does not request, format, log, or persist the Steam name or
     ID. Its status file contains only safe booleans and the public App ID.
   - The app-start path was not tested without Steam running because this
     evaluation must not close or sign out the user's client.

6. **WebView2 availability**
   - The raw staged executable was not tested on a machine without WebView2.
     Inferred from the WRY/Tauri path, it cannot create a WebView2 controller
     there and will fail during application startup rather than fall back to a
     different renderer.
   - For a Steam depot with no installer, the documented choices are to assume a
     compatible Evergreen Runtime is already present, run the roughly 1.8 MiB
     embedded bootstrapper (requires a network connection), ship the roughly
     127 MiB offline installer, or ship a fixed runtime (roughly 180 MiB) beside
     the game. The fixed-runtime route gives an installer-free depot and avoids a
     first-run download, but trades away the small download.

7. **Problems and surprises**
   - WebView2's multiprocess working set is much larger than the 4.4 MiB staged
     app; the measured whole tree used about 591 MiB.
   - The Steamworks Redistributable DLL is a required sibling of the executable
     and must be included explicitly. The WebView2 loader is also staged beside
     the executable.
   - A first test run showed that the Steam API can emit internal diagnostics to
     inherited standard handles. The prototype redirects inherited stdout and
     stderr before initializing Steam so a release does not expose a Steam
     identity through console diagnostics.
   - F11 fullscreen was not supplied by the web frontend or the base window
     configuration. A small global-shortcut plugin was required.
   - Tauri expects a Windows-native C++ build setup. The per-user GNU workaround
     added tooling complexity and is not a good production basis.

### Inferred or code-reviewed, not runtime-measured

- When `Client::init_app(480)` returns an error, `main` continues into the
  normal Tauri startup and writes `connected=false` and
  `identity_returned=false`. This was code-reviewed, but not exercised while
  Steam was stopped.
- The WebView2-missing behavior and installer size options above come from the
  Tauri/WRY and Tauri configuration documentation, not from removing the
  Runtime from this machine.

## Assessment

The existing Ghostwake web game is compatible with WebView2: Pixi/WebGL, its
mission URL model, keyboard controls, and the plan/Resolve flow all worked
unchanged in the bundled shell. Tauri is therefore a sound wrapper candidate
for a small Windows Steam build.

The main counts against it are the WebView2 runtime dependency, the approximately
591 MiB measured WebView2 process-tree footprint, and the need to make Steam
and WebView2 native dependencies part of the depot story. The executable itself
is 3.97 MiB; the full three-file staged app is 4.43 MiB.
