# BLUEWALKER Tactical Console — AI Agent Handoff & Architecture Guide

## 1. Project Concept & Aesthetic Theme
- **Title**: `BLUEWALKER // TACTICAL CYBER-OPERATIONS CONSOLE`
- **Concept**: A cinematic OS-style floating-window web hacking simulator inspired by the hacker collective "BlueWalker" from the drama *VIVANT*, combining Hollywood-grade tactical GUI immersion with authentic real-world Linux / network / DB / GIS / SDR / AI inference CLI syntax.
- **Visual Palette**:
  - Obsidian (`#03060b`) + Dark glass panels + Tactical corner brackets. The glass is painted: do not use `backdrop-filter`. With 11 windows a live blur took more than half of the page's GPU time and, next to other busy apps, pushed 60 fps down to 27–48.
  - Accents: Cyan (`#00f0ff`), Electric Blue (`#1d7afc`), Amber (`#ffb020`), Crimson (`#ff2a4b`), Emerald (`#00ff88`)
  - Fonts: `JetBrains Mono`, `Share Tech Mono`, `Rajdhani`

## 2. Strict Invariants (DO NOT BREAK)
1. **Terminal Keystroke Engine (`1 Key = 1 Character`, Zero Ghost Text)**:
   - Pressing any printable character key advances the active scenario command by **strictly 1 character** (`Backspace` deletes 1 character). Never jump by whole words/chunks.
   - **Never display grayed-out upcoming ghost/spoiler command text** in the prompt line. Render only `prompt` + `actually typed substring` + `blinking cursor`.
   - The no-spoiler rule covers the whole page: no tooltip, attribute or hidden element may hold text of a command that has not been typed. `KillChainBar` only looks up the steps that were reached; the others read `PHASE 08 // LOCKED`.
   - `Enter` executes the command (auto-completing remaining characters if pressed mid-line), streams stdout sequentially, opens/pulses linked GUI popups, mutates simulation state, and triggers fullscreen overlays & HUD toasts.
   - The global capture-phase `keydown` listener in `src/App.tsx` keeps typing alive whatever has the focus, buttons and the mission `<select>` included. Only a real text field keeps its keystrokes. The order inside it matters: launcher (`1`–`4` pick a mission, `Esc` resumes) → overlay dismissal → modifiers (`Alt/⌥ + 1..4` = layouts, the rest belongs to the browser) → shell.
2. **Authentic Real-World Command Syntax**:
   - Use genuine POSIX / Linux / DevOps / GIS / SDR / AI CLI tools (`wg`, `ip route`, `ssh -J -L`, `dig`, `traceroute`, `tcpdump`, `tshark`, `birdc`, `psql`, `jq`, `openssl dgst`, `ffmpeg -stream_loop`, `gdalwarp`, `candump`, `cansend`, `uhd_siggen`, `hackrf_sweep`, `whisper-cli`, `mbpoll`, `mosquitto_pub`, `mosquitto_sub`, `realesrgan`, `dlib`, `onnxruntime`, `sqlite3`, etc.) rather than fictional toy command names.
   - Shell and windows must tell the same story: the hex window starts with the bytes the terminal printed (`fx/payloads.ts`), node addresses are the ones in the commands (`data/clusters.ts`), and whisper timestamps are those of the recording being played (`fx/speech.ts`).
   - The site is public, so never use an address, AS number, phone number or bank code that belongs to a real third party. Use RFC 1918 / RFC 5737 addresses, AS64496–64511, masked or 555-01xx phone numbers and bank codes ending in `0`.
3. **Independent Floating Window Manager**:
   - All 11 windows (including `terminal` itself) are independent floating windows supporting titlebar drag, 8-directional edge/corner resize, click-to-front `z-index` focus, minimize, close, and one-click restore/summon from the bottom DockBar.
   - This holds in **every** layout mode. A window moved or resized by hand is pinned (`userPlaced`) and automatic layouts leave it alone until the user unpins it or picks a layout again.
   - The shell never stays buried: `restack()` in `layout/desk.ts` raises it whenever anything covers it, and the first keystroke brings it back if it was closed or minimized.
4. **Zero External Audio Assets**:
   - All audio FX are procedurally synthesized via Web Audio API in `src/audio/soundEngine.ts` with mute support.
   - House style, asked for by the owner: **dark, machine-like, cyber**. No clean sine/triangle notes, no upward jingles, no major chords ("too pop and cute"). Errors must feel dangerous: semitones or tritones chopped 30–150 times a second.
5. **Fullscreen overlays never get in the way**:
   - All six fade by themselves within 1.2–1.5 s (fade starts at 1150 ms, removal at 1420 ms) and disappear at once on any key or click. The dismissing key types nothing, and `hushEffects()` cuts the sound with the picture.
   - Their timers depend on the overlay id only. Do not add props or state to that effect: an unrelated re-render would restart them.
6. **60 fps with all 11 windows open**. See "Canvases" below before adding an animation.

## 3. Codebase Structure
- `index.html`: Page head, including the card for shared links (`og:` lines, full addresses of the public site).
- `public/`: Copied into the build unchanged: icons, `og-image.jpg` (link preview picture) and `_headers` (response headers for Cloudflare; not served itself).
- `design/og-image.html`: Source of the link preview picture, drawn with the app's own globe. Not published. README.md has the export command.
- `src/types/console.ts`: Core types (`WindowId` x11, `LayoutMode` x4, `OverlayStyle` x6, `ModuleSimulationState`, `Scenario`, `ScenarioCommand` with its `killChain` tag).
- `src/App.tsx`: Root state, keystroke engine, command execution scheduler. Each window body is memoized on its own slice of the simulation state, so typing re-renders the shell and nothing else.
- `src/layout/` (pure functions, no DOM, except the hook):
  - `layoutEngine.ts`: `(windows, mode, viewport) -> windows` for `grid`, `focus`, `cascade`, `free`.
  - `desk.ts`: every desktop transition (open popups, summon, close, pin, stage, relayout) as `(desk, action) -> desk`.
  - `useWindowManager.ts`: React binding; `planPopups()` answers "where would this window land?" without moving anything.
- `src/data/`:
  - `scenarios.ts`: 4 operations x 10 staged phases (40 handcrafted commands) + `getScenarioCommandAtStep()`, the endless `LIVE-OPS` generator after Phase 10.
  - `traceLevel.ts`: counter-trace percentage, derived from the outcomes so far (meter in the kill-chain bar and tension of the ambience).
  - `worldMap.ts` (coastlines), `globeRoutes.ts` (cities, routes, satellites), `clusters.ts` (network per mission), `windowDefaults.ts` (titles, accents, minimum sizes).
- `src/audio/soundEngine.ts`: Synthesizer. Signal path and house style are described at the top of the file.
- `src/fx/` (drawing and simulation without React):
  - `frameLoop.ts`, `useCanvasLoop.ts`: the shared animation loop.
  - `dataLink.ts`: streams that leave the prompt and hit the windows a command drives; zoom frames to and from the dock.
  - `globeScene.ts` (Three.js), `globeView.ts` (camera), `globeFallback.ts` (2D, when WebGL is missing).
  - `cctvScenes.ts`, `portrait.ts`, `satelliteSites.ts`, `radarScope.ts`, `payloads.ts`, `speech.ts`: what the modules show.
- `src/components/`:
  - `FloatingWindow.tsx`: Draggable, 8-way resizable window with `pulseTick` shockwave ring. Layout moves glide (FLIP on the compositor), hand moves are immediate.
  - `TerminalWindow.tsx`: Scrollable shell output with syntax colors & strict no-ghost prompt line.
  - `KillChainBar.tsx`: Mission timeline (ATT&CK tactic per phase, outcome color, trace meter, mission clock). Click a finished phase to find it in the shell log. Becomes a conveyor in LIVE-OPS.
  - `DataLinkLayer.tsx`: Canvas for `fx/dataLink.ts`.
  - `MissionLauncher.tsx`: Boot / switchable 4-scenario selection modal.
  - `TopBar.tsx`: Scenario switcher, six overlay previews (`BREACH`, `ORBIT`, `ALERT`, `PASSED`, `CLOAK`, `EMP`), layout switcher (`GRID`, `FOCUS`, `CASCADE`, `FREE`; it replaced the old `TILE` button), ambience and mute toggles, fullscreen, UTC clock.
  - `DockBar.tsx`: Bottom 11-module quick-summon dock with active/minimized/focused indicators.
  - `FullscreenOverlay.tsx`: The 6 fullscreen animations with cascading sub-popups.
  - `HudToastStack.tsx`: Non-blocking top-right cascading tactical notifications.
  - `Counter.tsx`, `Odometer.tsx`: Numbers that run up, digits that roll.
- `src/components/modules/` (10 Rich GUI Modules):
  1. `GlobeModule.tsx`: Dotted continents with coast glow, day/night side with city lights, great-circle arcs with packets, satellites on real inclinations. Drag to spin, wheel to zoom, click a node or a route to look at it.
  2. `CctvModule.tsx`: 4 feeds (NVG, FLIR, ANPR highway, underground corridor) with detections, click-to-zoom, loop spoof mode, SMPTE timecode.
  3. `BiometricsModule.tsx`: Super-resolution `RAW` → `P1` → `P2` → `P3`, 68-point landmarks with Delaunay mesh and head pose, ArcFace similarity. Hold and drag on the picture to compare with the raw crop. The portraits are synthetic and show nobody.
  4. `RadarModule.tsx`: HQ-9 / HT-233 scope (`SCANNING`, `TRACK_LOCK`, `DRFM_JAMMING` with phantom echoes, `MASTER_OVERRIDE` safe corridor). Echoes light up as the beam passes; click a track to select it.
  5. `LedgerModule.tsx`: SWIFT MT103 batch, `$10,000,000.00` → `$100,000,000.00` rewrite with rolling digits, message diff, HMAC-SHA256 with flipped bits.
  6. `TelemetryModule.tsx`: Spectrum from 20 Hz to 24 GHz with waterfall. Up to 20 kHz it is the **real** console audio (`soundEngine.readSpectrum()`), above that simulated RF. 12-port firewall matrix, AES-256 key recovery.
  7. `SatelliteModule.tsx`: Six sites, each painted per sensor (`SAR_SYNTHETIC`, `OPTICAL_KH11`, `THERMAL_IR`). Drag to pan, wheel to zoom, double-click to recentre.
  8. `PacketsModule.tsx`: Hex + ASCII stream of real file formats with field names on hover, byte map, entropy, injected ROP chain.
  9. `VoiceModule.tsx`: Two-channel spectrogram, voiceprint ring, transcript that decodes in step with the voices. Click a line to replay it.
  10. `TopologyModule.tsx`: Zoned network graph per mission with attack path and blast radius. Hover for host details, click to pin.

## 4. How It Works
- **Layout modes** (saved as `bw.layoutMode`): `grid` gives every window a tile; `focus` has one main stage and live thumbnails; `cascade` keeps every title bar readable; `free` leaves windows where they are and only finds a spot for new ones. Double-click a title bar for a temporary stage, again to return to exactly the same layout. On a workspace narrower than 760 px the shell sits on top instead of on the left.
- **Module sizes**: any module can be a stage, a tile or a 100 px thumbnail. CSS uses container queries on `.bw-window-body` (section "RESPONSIVE MODULES" at the end of `index.css`); canvases decide by their own `w`/`h`.
- **Canvases**: call `useCanvasLoop(({ ctx, w, h, t, dt, pointer }) => …)`. It handles density, resizing and cleanup, and shares one `requestAnimationFrame`. When all modules together cost more than 8 ms per frame they take turns, so typing stays smooth. Paint expensive things once into an offscreen canvas (see `getSite`, `getPortrait`, `scenePlate`). Do not start your own rAF loop in a module.
- **Command → windows**: `executeCurrentCommand()` plans the popups, launches the data links to where they will land, streams stdout, then opens the windows, changes the state and shows the overlay.
- **LIVE-OPS**: `ENDLESS_TEMPLATES` in `scenarios.ts` holds 8 operations as `(n, lap) => ScenarioCommand` (`n` = step number, `lap` = how often the list has come round). Vary sites, targets and calls by `lap`, and keep the functions pure: they are evaluated again for the kill-chain bar and the trace level.
- **Sound**: `playX()` methods build voices from `sample` (noise, digital garbage, packet radio, arcs), `stack` (overdriven oscillators), `clang` (struck metal), `snap` and `thud`. A limiter and a soft ceiling follow; peaks stay below 0.7 and `ALERT` is the loudest. The ambience starts with the mission, tightens with the trace level (`setTension`), can be switched off separately (`bw.ambience`) and stops in a hidden tab.

## 5. Commands & Checks
- Dev server (binds localhost + LAN): `npm run dev` (http://localhost:5173/)
- Typecheck & production build: `npm run build` (must finish without errors or warnings)
- Publish to https://bluewalker.eucaly-labs.net (Cloudflare Workers): `npx wrangler deploy` (builds first; settings and domain in `wrangler.jsonc`). Undo with `npx wrangler rollback`, take the site down with `npx wrangler delete`.
- `public/_headers` sends `no-transform` with the page, which keeps Cloudflare from adding its analytics script. Do not extend it to `/assets/*`: it also switches compression off.
- After a change, check in the browser, at least with one mission up to LIVE-OPS:
  - one character per key, none on dismissing an overlay; no upcoming text anywhere in the DOM
  - overlays gone after 1.2–1.5 s, on any key and on a click
  - drag, all 8 resize handles, focus, minimize, close and dock in all four layouts; the shell is never covered
  - no console errors; 60 fps with 11 windows (last measured at 1440×900 @2x: p95 16.8 ms per frame)

## 6. Going Back
- The work of December 2026 was done on the branch `feat/tactical-layouts-and-fx`, one commit per piece. `3024a09` is the last commit before it.
- Any stage: `git switch -c <name> <commit>`; every commit type-checks on its own. After a merge into `main`, undo everything with one `git revert -m 1 <merge commit>`.
- Later pieces build on earlier ones, so `git revert` of an old commit alone usually conflicts or stops compiling (the voice tap uses the sound engine of `0f1a665`, for example). Revert from the newest backwards.
- The owner wants every change to stay reversible: branch, commit in small pieces, and never rewrite pushed history.
