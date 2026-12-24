# BLUEWALKER Tactical Console — AI Agent Handoff & Architecture Guide

## 1. Project Concept & Aesthetic Theme
- **Title**: `BLUEWALKER // TACTICAL CYBER-OPERATIONS CONSOLE`
- **Concept**: A cinematic OS-style floating-window web hacking simulator inspired by the hacker collective "BlueWalker" from the drama *VIVANT*, combining Hollywood-grade tactical GUI immersion with authentic real-world Linux / network / DB / GIS / SDR / AI inference CLI syntax.
- **Visual Palette**:
  - Obsidian (`#03060b`) + Glassmorphism (`backdrop-filter: blur()`) + Tactical corner brackets
  - Accents: Cyan (`#00f0ff`), Electric Blue (`#1d7afc`), Amber (`#ffb020`), Crimson (`#ff2a4b`), Emerald (`#00ff88`)
  - Fonts: `JetBrains Mono`, `Share Tech Mono`, `Rajdhani`

## 2. Strict Invariants (DO NOT BREAK)
1. **Terminal Keystroke Engine (`1 Key = 1 Character`, Zero Ghost Text)**:
   - Pressing any printable character key advances the active scenario command by **strictly 1 character** (`Backspace` deletes 1 character). Never jump by whole words/chunks.
   - **Never display grayed-out upcoming ghost/spoiler command text** in the prompt line. Render only `prompt` + `actually typed substring` + `blinking cursor`.
   - `Enter` executes the command (auto-completing remaining characters if pressed mid-line), streams stdout sequentially, opens/pulses linked GUI popups, mutates simulation state, and triggers fullscreen overlays & HUD toasts.
   - Global capture-phase `keydown` listener in `src/App.tsx` ensures typing continues seamlessly regardless of which floating window or button currently has focus (except when `MissionLauncher` modal is open or an explicit form control like `<select>` is active).
2. **Authentic Real-World Command Syntax**:
   - Use genuine POSIX / Linux / DevOps / GIS / SDR / AI CLI tools (`wg`, `ip route`, `ssh -J -L`, `dig`, `traceroute`, `tcpdump`, `tshark`, `birdc`, `psql`, `jq`, `openssl dgst`, `ffmpeg -stream_loop`, `gdalwarp`, `candump`, `cansend`, `uhd_siggen`, `mbpoll`, `mosquitto_pub`, `realesrgan`, `dlib`, `onnxruntime`, `sqlite3`, etc.) rather than fictional toy command names.
3. **Independent Floating Window Manager**:
   - All 11 windows (including `terminal` itself) are independent floating windows supporting titlebar drag, 8-directional edge/corner resize, click-to-front `z-index` focus, minimize, close, and one-click restore/summon from the bottom DockBar.
4. **Zero External Audio Assets**:
   - All audio FX are procedurally synthesized via Web Audio API in `src/audio/soundEngine.ts` with mute support.

## 3. Codebase Structure
- `src/types/console.ts`: Core types (`WindowId` x11, `OverlayStyle` x6, `ModuleSimulationState`, `Scenario`, `ScenarioCommand`).
- `src/data/scenarios.ts`: 4 Operations x 10 staged phases (40 handcrafted commands) + `getScenarioCommandAtStep()` Endless `LIVE-OPS` generator after Phase 10.
- `src/data/windowDefaults.ts`: Responsive initial coordinates and dimensions for all 11 floating windows.
- `src/audio/soundEngine.ts`: Procedural Web Audio API synthesizer (keystrokes, command sweeps, log blips, alert klaxons, breach glitches, orbital sonar pings, stealth sweeps, EMP bursts, passed chords).
- `src/App.tsx`: Root desktop state, global capture-phase keystroke engine, command execution scheduler, window manager callbacks.
- `src/components/`:
  - `FloatingWindow.tsx`: Draggable, 8-way resizable tactical window container with `pulseTick` shockwave border ring.
  - `TerminalWindow.tsx`: Scrollable tactical shell output & strict no-ghost prompt line.
  - `MissionLauncher.tsx`: Boot / switchable 4-scenario selection modal.
  - `TopBar.tsx`: Scenario switcher, manual overlay test buttons (`BREACH`, `ORBIT`, `ALERT`, `PASSED`), `TILE` layout reset, audio mute, fullscreen toggle, UTC clock.
  - `DockBar.tsx`: Bottom 11-module quick-summon dock with active/minimized/focused indicators.
  - `FullscreenOverlay.tsx`: 6 auto-fading (~1.4s) & click/key-dismissible fullscreen animations (`ALERT`, `PASSED`, `BREACH`, `SATELLITE_LOCK`, `TRACE_EVADED`, `EMP_JAM`) with cascading sub-popups.
  - `HudToastStack.tsx`: Non-blocking top-right cascading tactical notifications.
- `src/components/modules/` (10 Rich GUI Modules):
  1. `GlobeModule.tsx`: Three.js WebGL rotating wireframe globe, continent point-cloud, animated great-circle routing arcs & traveling packet pulses (with 2D projection fallback).
  2. `CctvModule.tsx`: 4-split procedural Canvas surveillance feeds (NVG Green, FLIR Thermal, Highway Monochrome ANPR, Underground Corridor), click-to-zoom 1ch, 60s loop spoof mode, SMPTE timecode.
  3. `BiometricsModule.tsx`: Progressive Super-Resolution (`RAW` -> `Pass 1` -> `Pass 2` -> `Pass 3`), animated zoom, exact 68-point facial landmark mesh, ArcFace similarity meter.
  4. `RadarModule.tsx`: HQ-9 / HT-233 polar sweep scope (`SCANNING`, `TRACK_LOCK`, `DRFM_JAMMING` with 18+ phantom echoes, `MASTER_OVERRIDE` safe corridor).
  5. `LedgerModule.tsx`: SWIFT MT103 settlement batch table + `$10,000,000.00` -> `$100,000,000.00` animated rewrite & rolling HMAC-SHA256 digest recalculation.
  6. `TelemetryModule.tsx`: Real-time 60fps FFT spectrum + oscilloscope waveform, 12-port firewall breach matrix, AES/KRB5 keyspace progress.
  7. `SatelliteModule.tsx`: LEO orbital recon (`SAR_SYNTHETIC`, `OPTICAL_KH11`, `THERMAL_IR`), zoom `1.2x`–`3.8x`, topographic contours & converging reticle.
  8. `PacketsModule.tsx`: High-speed hex + ASCII frame buffer stream with injected frame highlighting.
  9. `VoiceModule.tsx`: Dual-channel VoIP/SRTP audio waveform visualizer & live decrypted multi-language transcript.
  10. `TopologyModule.tsx`: 7-node lateral compromise network graph with traveling edge sparks and expanding root shockwave rings.

## 4. Commands
- Dev server (binds localhost + LAN): `npm run dev` (http://localhost:5173/)
- Typecheck & production build: `npm run build`
