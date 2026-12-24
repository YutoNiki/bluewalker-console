import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Binary,
  Camera,
  Database,
  Globe,
  Network,
  Orbit,
  Radar,
  Radio,
  ScanFace,
  TerminalSquare,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { DataLinkLayer } from './components/DataLinkLayer';
import { DockBar } from './components/DockBar';
import { FloatingWindow } from './components/FloatingWindow';
import { FullscreenOverlay } from './components/FullscreenOverlay';
import { HudToastStack } from './components/HudToastStack';
import { KillChainBar } from './components/KillChainBar';
import { MissionLauncher } from './components/MissionLauncher';
import { TerminalHistoryEntry, TerminalWindow } from './components/TerminalWindow';
import { TopBar } from './components/TopBar';
import { BiometricsModule } from './components/modules/BiometricsModule';
import { CctvModule } from './components/modules/CctvModule';
import { GlobeModule } from './components/modules/GlobeModule';
import { LedgerModule } from './components/modules/LedgerModule';
import { PacketsModule } from './components/modules/PacketsModule';
import { RadarModule } from './components/modules/RadarModule';
import { SatelliteModule } from './components/modules/SatelliteModule';
import { TelemetryModule } from './components/modules/TelemetryModule';
import { TopologyModule } from './components/modules/TopologyModule';
import { VoiceModule } from './components/modules/VoiceModule';
import {
  createInitialSimState,
  getScenarioCommandAtStep,
  SCENARIOS,
} from './data/scenarios';
import { traceLevel } from './data/traceLevel';
import { dataLink } from './fx/dataLink';
import { isVisible, Rect, WORKSPACE_TOP } from './layout/layoutEngine';
import { LAYOUT_MODES, useWindowManager } from './layout/useWindowManager';
import {
  HudNotification,
  LayoutMode,
  ModuleSimulationState,
  OverlayPayload,
  OverlayStyle,
  Scenario,
  ScenarioCommand,
  WindowId,
} from './types/console';

const WINDOW_ICONS: Record<WindowId, React.ReactNode> = {
  terminal: <TerminalSquare size={15} />,
  globe: <Globe size={15} />,
  cctv: <Camera size={15} />,
  biometrics: <ScanFace size={15} />,
  radar: <Radar size={15} />,
  ledger: <Database size={15} />,
  telemetry: <Activity size={15} />,
  satellite: <Orbit size={15} />,
  packets: <Binary size={15} />,
  voice: <Radio size={15} />,
  topology: <Network size={15} />,
};

const WINDOW_ORDER = Object.keys(WINDOW_ICONS) as WindowId[];

/** Endless LIVE-OPS must not grow the DOM forever */
const MAX_HISTORY = 360;

const LINE_INTERVAL_MS = 50;
/** Shorter than this and the data stream to the popups reads as a flicker */
const MIN_STREAM_MS = 360;

const LAYOUT_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4'];

/** Printable physical keys, for presses that an IME or dead key reports without a character */
const CHAR_CODES =
  /^(Key|Digit|Numpad|Intl|Space|Minus|Equal|Bracket|Backslash|Semicolon|Quote|Backquote|Comma|Period|Slash)/;

const TEXT_INPUT_TYPES = /^(text|search|email|url|tel|password|number)$/;

/** Only a real text field may keep its keystrokes; a focused button or select must not mute the shell */
function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) return TEXT_INPUT_TYPES.test(target.type);
  return target instanceof HTMLTextAreaElement;
}

/** Stereo position (-0.8 .. 0.8) of something on screen */
const screenPan = (r: Rect) => (((r.x + r.width / 2) / window.innerWidth) * 2 - 1) * 0.8;

function createBannerHistory(scenario: Scenario): TerminalHistoryEntry[] {
  const stamp = Date.now();
  return [
    {
      id: `ban-1-${scenario.id}-${stamp}`,
      kind: 'banner',
      text: `BLUEWALKER TACTICAL SHELL // ${scenario.codename}`,
    },
    {
      id: `ban-2-${scenario.id}-${stamp}`,
      kind: 'stdout',
      level: 'dim',
      text: `[SYS] CLEARANCE: ${scenario.clearance} | 10 STAGED PHASES + ENDLESS LIVE-OPS`,
    },
    {
      id: `ban-3-${scenario.id}-${stamp}`,
      kind: 'stdout',
      level: 'info',
      text: `[SYS] Ready. Type any character key (1 key = 1 char) and press [ENTER] to execute.`,
    },
  ];
}

export const App: React.FC = () => {
  const [scenarioId, setScenarioId] = useState<Scenario['id']>('marubishi');
  const [launcherOpen, setLauncherOpen] = useState<boolean>(true);
  const [hasLaunchedOnce, setHasLaunchedOnce] = useState<boolean>(false);
  const [muted, setMuted] = useState<boolean>(false);
  const [ambience, setAmbience] = useState<boolean>(() => soundEngine.isAmbienceOn());

  const activeScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0],
    [scenarioId]
  );

  const { desk, actions: wm } = useWindowManager(SCENARIOS[0].initialWindows);

  const [stepIndex, setStepIndex] = useState<number>(0);
  const [missionStart, setMissionStart] = useState<number>(() => Date.now());
  const [typedCount, setTypedCount] = useState<number>(0);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [history, setHistory] = useState<TerminalHistoryEntry[]>(() =>
    createBannerHistory(SCENARIOS[0])
  );

  const [simState, setSimState] = useState<ModuleSimulationState>(() =>
    createInitialSimState('marubishi')
  );

  const [overlay, setOverlay] = useState<OverlayPayload | null>(null);
  const [hudToasts, setHudToasts] = useState<HudNotification[]>([]);
  const [screenGlitch, setScreenGlitch] = useState<boolean>(false);
  const timersRef = useRef<Set<number>>(new Set());

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(() => {
      timersRef.current.delete(id);
      fn();
    }, ms);
    timersRef.current.add(id);
  }, []);

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current.clear();
  }, []);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

  const appendHistory = useCallback((entry: TerminalHistoryEntry) => {
    setHistory((prev) => [...prev.slice(-(MAX_HISTORY - 1)), entry]);
  }, []);

  const pushHudToasts = useCallback(
    (
      items: Array<{
        tag: string;
        message: string;
        accent: 'cyan' | 'amber' | 'crimson' | 'emerald';
      }>
    ) => {
      const created: HudNotification[] = items.map((item, idx) => ({
        id: Date.now() + Math.random() + idx,
        ...item,
      }));
      setHudToasts((prev) => [...prev.slice(-4), ...created]);
      created.forEach((c) => {
        schedule(() => {
          setHudToasts((prev) => prev.filter((item) => item.id !== c.id));
        }, 3600);
      });
    },
    [schedule]
  );

  const initializeScenario = useCallback(
    (id: Scenario['id']) => {
      clearPendingTimers();
      const target = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
      setScenarioId(target.id);
      dataLink.clear();
      setMissionStart(Date.now());
      setStepIndex(0);
      setTypedCount(0);
      setIsExecuting(false);
      setOverlay(null);
      setHudToasts([]);
      setScreenGlitch(false);
      setHistory(createBannerHistory(target));
      setSimState(createInitialSimState(target.id));

      wm.reset(target.initialWindows);
      setLauncherOpen(false);
      setHasLaunchedOnce(true);
      soundEngine.playBoot();
      soundEngine.startAmbience();

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [clearPendingTimers, wm]
  );

  const triggerOverlay = useCallback((payload: Omit<OverlayPayload, 'id'>) => {
    switch (payload.type) {
      case 'ALERT':
        soundEngine.playAlertKlaxon();
        break;
      case 'PASSED':
        soundEngine.playPassedChord();
        break;
      case 'BREACH':
        soundEngine.playBreachGlitch();
        break;
      case 'SATELLITE_LOCK':
        soundEngine.playOrbitalLock();
        break;
      case 'TRACE_EVADED':
        soundEngine.playTraceEvade();
        break;
      case 'EMP_JAM':
        soundEngine.playEmpJam();
        break;
    }
    setOverlay({
      ...payload,
      id: Date.now() + Math.random(),
    });
  }, []);

  const dismissOverlay = useCallback(() => setOverlay(null), []);

  /** Dismissed by hand: the alarm stops with the picture */
  const skipOverlay = useCallback(() => {
    soundEngine.hushEffects();
    setOverlay(null);
  }, []);

  const handleTestOverlay = useCallback(
    (style: OverlayStyle) => {
      const presets: Record<OverlayStyle, Omit<OverlayPayload, 'id'>> = {
        ALERT: {
          type: 'ALERT',
          title: 'INTRUSION ALERT',
          subtitle: 'HOSTILE SOC COUNTER-TRACE DETECTED // FIREWALL BREACH',
          code: 'TEST_ALERT_0xFF',
        },
        PASSED: {
          type: 'PASSED',
          title: 'ACCESS GRANTED',
          subtitle: 'SYSTEM OVERRIDE COMPLETE // MASTER PRIVILEGE VERIFIED',
          code: 'TEST_PASSED_0x00',
        },
        BREACH: {
          type: 'BREACH',
          title: 'SESSION OVERRIDE LANDED',
          subtitle: 'CORE CONTROLLER HOOKED // MULTI-NODE ACCESS UNLOCKED',
          code: 'TEST_BREACH_0x7A',
        },
        SATELLITE_LOCK: {
          type: 'SATELLITE_LOCK',
          title: 'ORBITAL SAR UPLINK LOCKED',
          subtitle: 'KH-11 / SAR MULTI-SPECTRAL TELEMETRY SYNCHRONIZED',
          code: 'TEST_ORBIT_0x11',
        },
        TRACE_EVADED: {
          type: 'TRACE_EVADED',
          title: 'COUNTER-TRACE EVADED',
          subtitle: '4-HOP ONION CIRCUIT ROTATED // ZERO FORENSICS',
          code: 'TEST_CLOAK_0x04',
        },
        EMP_JAM: {
          type: 'EMP_JAM',
          title: 'DRFM SPECTRUM SATURATED',
          subtitle: '24 PHANTOM ECHOES INJECTED // RADAR BLINDED',
          code: 'TEST_DRFM_0x99',
        },
      };
      triggerOverlay(presets[style]);
    },
    [triggerOverlay]
  );

  /** Streams the executed command from the prompt to every window it is about to open or update */
  const launchDataLinks = useCallback(
    (cmd: ScenarioCommand, travelMs: number) => {
      const cursor = document.querySelector('.bw-term-cursor')?.getBoundingClientRect();
      if (!cursor) return;
      const toOpen = cmd.effect.openWindows ?? [];
      const linked = new Set([...toOpen, ...(cmd.effect.pulseWindows ?? [])]);
      const current = wm.peek();
      const planned = wm.planPopups(toOpen);
      const targets = [...linked]
        .filter((id) => id !== 'terminal' && isVisible(planned[id]))
        .map((id) => {
          const { x, y, width, height, accent, title } = planned[id];
          return { rect: { x, y, width, height }, accent, title, isNew: !isVisible(current[id]) };
        });
      dataLink.launch(
        { x: cursor.left + cursor.width / 2, y: cursor.top + cursor.height / 2 },
        targets,
        cmd.command,
        travelMs
      );
      soundEngine.playDataLink(
        targets.map((t) => screenPan(t.rect)),
        travelMs / 1000
      );
    },
    [wm]
  );

  const executeCurrentCommand = useCallback(() => {
    if (isExecuting) return;

    const cmd = getScenarioCommandAtStep(activeScenario, stepIndex);
    const totalStreamTime = Math.max(MIN_STREAM_MS, cmd.stdout.length * LINE_INTERVAL_MS + 80);
    launchDataLinks(cmd, totalStreamTime);
    setIsExecuting(true);
    setTypedCount(cmd.command.length);
    soundEngine.playCommandExec();

    appendHistory({
      id: `cmd-${cmd.id}-${Date.now()}`,
      kind: 'command',
      commandId: cmd.id,
      prompt: cmd.prompt,
      text: cmd.command,
    });

    cmd.stdout.forEach((line, idx) => {
      schedule(() => {
        soundEngine.playLogTick(line.level === 'err' || line.level === 'warn' ? line.level : 'plain');
        appendHistory({
          id: `out-${cmd.id}-${idx}-${Date.now()}`,
          kind: 'stdout',
          text: line.text,
          level: line.level || 'info',
        });
      }, line.delayMs ?? (idx + 1) * LINE_INTERVAL_MS);
    });

    schedule(() => {
      if (cmd.effect.mutateState) {
        setSimState((prev) => cmd.effect.mutateState!(prev));
      }

      if (cmd.effect.screenGlitch) {
        setScreenGlitch(true);
        schedule(() => setScreenGlitch(false), 480);
      }

      if (cmd.effect.hudToasts && cmd.effect.hudToasts.length > 0) {
        pushHudToasts(cmd.effect.hudToasts);
      }

      const toOpen = cmd.effect.openWindows || [];
      const toPulse = cmd.effect.pulseWindows || toOpen;

      if (toOpen.length > 0 || toPulse.length > 0) {
        wm.openPopups(toOpen, toPulse);
        const landed = wm.peek();
        soundEngine.playWindowOpen(
          [...new Set([...toOpen, ...toPulse])]
            .filter((id) => isVisible(landed[id]))
            .map((id) => screenPan(landed[id]))
        );
      }
      soundEngine.playPhaseAdvance(stepIndex);

      if (cmd.effect.overlay) {
        const ov = cmd.effect.overlay;
        schedule(() => {
          triggerOverlay({
            type: ov.type,
            title: ov.title,
            subtitle: ov.subtitle,
            code: ov.code,
          });
        }, ov.delayMs ?? 110);
      }

      setStepIndex((prev) => prev + 1);
      setTypedCount(0);
      setIsExecuting(false);
    }, totalStreamTime);
  }, [
    activeScenario,
    appendHistory,
    isExecuting,
    launchDataLinks,
    pushHudToasts,
    schedule,
    stepIndex,
    triggerOverlay,
    wm,
  ]);

  const handleSelectLayout = useCallback(
    (mode: LayoutMode) => {
      wm.setMode(mode);
      soundEngine.playLayoutShift();
    },
    [wm]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const hasModifier = e.metaKey || e.ctrlKey || e.altKey;

      if (launcherOpen) {
        if (e.key === 'Escape' && hasLaunchedOnce) {
          e.preventDefault();
          setLauncherOpen(false);
        }
        const picked = SCENARIOS[Number(e.key) - 1];
        if (picked && !hasModifier) {
          e.preventDefault();
          initializeScenario(picked.id);
        }
        return;
      }

      if (overlay) {
        // Any key dismisses instantly; browser shortcuts (Cmd+R etc.) keep working
        if (!hasModifier) e.preventDefault();
        skipOverlay();
        return;
      }

      if (hasModifier) {
        const slot = LAYOUT_KEYS.indexOf(e.code);
        if (slot >= 0 && e.altKey && !e.metaKey && !e.ctrlKey) {
          e.preventDefault();
          e.stopPropagation();
          handleSelectLayout(LAYOUT_MODES[slot]);
        }
        return;
      }

      if (isTextEntry(e.target)) return;

      // IME / dead keys report key="Process" or "Dead": still exactly one character per press
      const isCharKey =
        e.key.length === 1 ||
        ((e.key === 'Process' || e.key === 'Dead' || e.key === 'Unidentified') &&
          CHAR_CODES.test(e.code));

      if (!isCharKey && e.key !== 'Enter' && e.key !== 'Backspace') return;

      // From here on the key belongs to the shell, whichever button, select or popup has focus
      e.preventDefault();
      e.stopPropagation();
      if (isExecuting) return;
      wm.revealTerminal();

      if (e.key === 'Enter') {
        executeCurrentCommand();
        return;
      }

      if (e.key === 'Backspace') {
        soundEngine.playBackspace();
        setTypedCount((prev) => Math.max(0, prev - 1));
        return;
      }

      // STRICT 1 KEY = 1 CHARACTER PROGRESSION
      const currentCmd = getScenarioCommandAtStep(activeScenario, stepIndex);
      soundEngine.playKeystroke(e.code);
      setTypedCount((prev) => Math.min(currentCmd.command.length, prev + 1));
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [
    activeScenario,
    executeCurrentCommand,
    handleSelectLayout,
    hasLaunchedOnce,
    initializeScenario,
    isExecuting,
    launcherOpen,
    overlay,
    skipOverlay,
    stepIndex,
    wm,
  ]);

  const handleToggleMute = useCallback(() => {
    const next = !soundEngine.isMuted();
    soundEngine.setMuted(next);
    setMuted(next);
  }, []);

  const handleToggleAmbience = useCallback(() => {
    const next = !soundEngine.isAmbienceOn();
    soundEngine.setAmbience(next);
    setAmbience(next);
  }, []);

  // The drone tightens with the trace meter
  useEffect(() => {
    soundEngine.setTension(traceLevel(activeScenario, stepIndex) / 100);
  }, [activeScenario, stepIndex]);

  const patchSim = useCallback(
    <K extends keyof ModuleSimulationState>(key: K, change: Partial<ModuleSimulationState[K]>) =>
      setSimState((p) => ({ ...p, [key]: { ...p[key], ...change } })),
    []
  );

  const restartScenario = useCallback(
    () => initializeScenario(activeScenario.id),
    [activeScenario.id, initializeScenario]
  );

  // Every body is memoized on its own slice: typing re-renders the shell and nothing else
  const bodies: Record<WindowId, React.ReactNode> = {
    terminal: useMemo(
      () => (
        <TerminalWindow
          scenario={activeScenario}
          stepIndex={stepIndex}
          typedCount={typedCount}
          isExecuting={isExecuting}
          history={history}
          onResetScenario={restartScenario}
        />
      ),
      [activeScenario, history, isExecuting, restartScenario, stepIndex, typedCount]
    ),
    globe: useMemo(() => <GlobeModule state={simState.globe} />, [simState.globe]),
    cctv: useMemo(
      () => (
        <CctvModule
          state={simState.cctv}
          onSelectChannel={(selectedChannel) => patchSim('cctv', { selectedChannel })}
          onToggleLoop={() => {
            soundEngine.playUiClick();
            patchSim('cctv', { loopInjected: !simState.cctv.loopInjected });
          }}
        />
      ),
      [patchSim, simState.cctv]
    ),
    biometrics: useMemo(
      () => (
        <BiometricsModule
          state={simState.biometrics}
          onSetPass={(passLevel) => patchSim('biometrics', { passLevel })}
        />
      ),
      [patchSim, simState.biometrics]
    ),
    radar: useMemo(
      () => (
        <RadarModule
          state={simState.radar}
          onChangeMode={(mode) => {
            soundEngine.playUiClick();
            patchSim('radar', {
              mode,
              threatCount: mode === 'DRFM_JAMMING' ? 24 : mode === 'MASTER_OVERRIDE' ? 2 : 7,
            });
          }}
        />
      ),
      [patchSim, simState.radar]
    ),
    ledger: useMemo(
      () => (
        <LedgerModule
          state={simState.ledger}
          onToggleTamper={() => patchSim('ledger', { tampered: !simState.ledger.tampered })}
        />
      ),
      [patchSim, simState.ledger]
    ),
    telemetry: useMemo(
      () => <TelemetryModule state={simState.telemetry} />,
      [simState.telemetry]
    ),
    satellite: useMemo(
      () => (
        <SatelliteModule
          state={simState.satellite}
          onChangeMode={(orbitMode) => patchSim('satellite', { orbitMode })}
          onZoomChange={(zoomLevel) => patchSim('satellite', { zoomLevel })}
        />
      ),
      [patchSim, simState.satellite]
    ),
    packets: useMemo(
      () => (
        <PacketsModule
          state={simState.packets}
          onTriggerInject={() =>
            patchSim('packets', {
              exploitActive: !simState.packets.exploitActive,
              injectedBytes: simState.packets.injectedBytes + 16384,
            })
          }
        />
      ),
      [patchSim, simState.packets]
    ),
    voice: useMemo(() => <VoiceModule state={simState.voice} />, [simState.voice]),
    topology: useMemo(() => <TopologyModule state={simState.topology} />, [simState.topology]),
  };

  const jumpToCommand = useCallback(
    (commandId: string) => {
      wm.revealTerminal();
      const line = document.querySelector(`[data-command-id="${commandId}"]`);
      if (!line) return;
      line.scrollIntoView({ block: 'start', behavior: 'smooth' });
      line.animate(
        [{ backgroundColor: 'rgba(0, 240, 255, 0.35)' }, { backgroundColor: 'rgba(0, 240, 255, 0)' }],
        { duration: 1300, easing: 'ease-out' }
      );
    },
    [wm]
  );

  /** Zoom frames between a window and its dock button, in whichever direction it is travelling */
  const zoomToDock = useCallback(
    (id: WindowId, direction: 'in' | 'out') => {
      const dock = document.querySelector(`[data-testid="dock-btn-${id}"]`)?.getBoundingClientRect();
      if (!dock) return;
      const { x, y, width, height, accent } = wm.peek()[id];
      const win = { x, y, width, height };
      const button = { x: dock.left, y: dock.top, width: dock.width, height: dock.height };
      if (direction === 'in') dataLink.zoom(win, button, accent);
      else dataLink.zoom(button, win, accent);
    },
    [wm]
  );

  const handleMinimize = useCallback(
    (id: WindowId) => {
      zoomToDock(id, 'in');
      soundEngine.playWindowClose(screenPan(wm.peek()[id]));
      wm.minimize(id);
    },
    [wm, zoomToDock]
  );

  const handleClose = useCallback(
    (id: WindowId) => {
      soundEngine.playWindowClose(screenPan(wm.peek()[id]));
      wm.close(id);
    },
    [wm]
  );

  const handleToggleStage = useCallback(
    (id: WindowId) => {
      if (id !== 'terminal') soundEngine.playLayoutShift();
      wm.toggleStage(id);
    },
    [wm]
  );

  const handleSummon = useCallback(
    (id: WindowId) => {
      const wasHidden = !isVisible(wm.peek()[id]);
      wm.summon(id);
      if (wasHidden) {
        zoomToDock(id, 'out');
        soundEngine.playWindowOpen([screenPan(wm.peek()[id])]);
      } else {
        soundEngine.playUiClick();
      }
    },
    [wm, zoomToDock]
  );

  const phaseBadge =
    stepIndex < activeScenario.commands.length
      ? `PHASE ${stepIndex + 1}/${activeScenario.commands.length}`
      : `LIVE-OPS #${stepIndex + 1}`;

  const openLauncher = useCallback(() => setLauncherOpen(true), []);
  const closeLauncher = useCallback(() => setLauncherOpen(false), []);
  const dismissToast = useCallback(
    (id: number) => setHudToasts((prev) => prev.filter((t) => t.id !== id)),
    []
  );

  return (
    <div
      className={`bw-desktop ${screenGlitch ? 'is-glitching' : ''}`}
      data-layout={desk.mode}
      style={{ '--bw-ws-top': `${WORKSPACE_TOP}px` } as React.CSSProperties}
    >
      <div className="bw-bg-grid" aria-hidden="true" />
      <div className="bw-bg-vignette" aria-hidden="true" />
      <div className="bw-bg-watermark" aria-hidden="true">
        <div className="bw-wm-emblem">BLUEWALKER</div>
        <div className="bw-wm-sub">
          AUTONOMOUS TACTICAL CYBER-WARFARE ENVIRONMENT // {activeScenario.codename}
        </div>
      </div>

      <TopBar
        activeScenario={activeScenario}
        muted={muted}
        ambience={ambience}
        layoutMode={desk.mode}
        onOpenLauncher={openLauncher}
        onSelectScenario={initializeScenario}
        onTriggerTestOverlay={handleTestOverlay}
        onSelectLayout={handleSelectLayout}
        onToggleMute={handleToggleMute}
        onToggleAmbience={handleToggleAmbience}
      />

      <KillChainBar
        scenario={activeScenario}
        stepIndex={stepIndex}
        typedCount={typedCount}
        isExecuting={isExecuting}
        startedAt={missionStart}
        onJumpToCommand={jumpToCommand}
      />

      {/* Non-blocking cascading HUD Tactical Notifications */}
      <HudToastStack toasts={hudToasts} onDismissToast={dismissToast} />

      <main className="bw-workspace">
        {WINDOW_ORDER.map((id) => (
          <FloatingWindow
            key={id}
            win={desk.windows[id]}
            isFocused={desk.focusedId === id}
            icon={WINDOW_ICONS[id]}
            badge={id === 'terminal' ? phaseBadge : undefined}
            autoLayout={desk.mode !== 'free'}
            onFocus={wm.focus}
            onClose={handleClose}
            onMinimize={handleMinimize}
            onMove={wm.move}
            onResize={wm.resize}
            onToggleStage={handleToggleStage}
            onUnpin={wm.unpin}
          >
            {bodies[id]}
          </FloatingWindow>
        ))}
      </main>

      <DataLinkLayer />

      <DockBar
        windows={desk.windows}
        focusedWindowId={desk.focusedId}
        onSummonWindow={handleSummon}
      />

      <MissionLauncher
        isOpen={launcherOpen}
        activeScenarioId={activeScenario.id}
        onSelectScenario={initializeScenario}
        onClose={closeLauncher}
        canDismiss={hasLaunchedOnce}
      />

      <FullscreenOverlay overlay={overlay} onExpire={dismissOverlay} onSkip={skipOverlay} />
    </div>
  );
};

export default App;
