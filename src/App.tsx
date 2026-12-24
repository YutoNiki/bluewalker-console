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
import { DockBar } from './components/DockBar';
import { FloatingWindow } from './components/FloatingWindow';
import { FullscreenOverlay } from './components/FullscreenOverlay';
import { HudToastStack } from './components/HudToastStack';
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
import { createInitialWindows } from './data/windowDefaults';
import {
  HudNotification,
  ModuleSimulationState,
  OverlayPayload,
  OverlayStyle,
  Scenario,
  WindowId,
  WindowState,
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

function createBannerHistory(scenario: Scenario): TerminalHistoryEntry[] {
  return [
    {
      id: `ban-1-${scenario.id}-${Date.now()}`,
      kind: 'banner',
      text: `╔══════════════════════════════════════════════════════════════════════════╗`,
    },
    {
      id: `ban-2-${scenario.id}-${Date.now()}`,
      kind: 'banner',
      text: `║ BLUEWALKER TACTICAL SHELL // ${scenario.codename.padEnd(43, ' ')} ║`,
    },
    {
      id: `ban-3-${scenario.id}-${Date.now()}`,
      kind: 'banner',
      text: `╚══════════════════════════════════════════════════════════════════════════╝`,
    },
    {
      id: `ban-4-${scenario.id}-${Date.now()}`,
      kind: 'stdout',
      level: 'dim',
      text: `[SYS] CLEARANCE: ${scenario.clearance} | 10 STAGED PHASES + ENDLESS LIVE-OPS`,
    },
    {
      id: `ban-5-${scenario.id}-${Date.now()}`,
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

  const activeScenario = useMemo(
    () => SCENARIOS.find((s) => s.id === scenarioId) || SCENARIOS[0],
    [scenarioId]
  );

  const [windows, setWindows] = useState<Record<WindowId, WindowState>>(() =>
    createInitialWindows(
      typeof window !== 'undefined' ? window.innerWidth : 1440,
      typeof window !== 'undefined' ? window.innerHeight : 900,
      SCENARIOS[0].initialWindows
    )
  );
  const zCounterRef = useRef<number>(50);
  const [focusedWindowId, setFocusedWindowId] = useState<WindowId | null>('terminal');

  const [stepIndex, setStepIndex] = useState<number>(0);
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
  const timersRef = useRef<number[]>([]);

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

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
        const tid = window.setTimeout(() => {
          setHudToasts((prev) => prev.filter((item) => item.id !== c.id));
        }, 3600);
        timersRef.current.push(tid);
      });
    },
    []
  );

  const bringToFront = useCallback((id: WindowId) => {
    const nextZ = ++zCounterRef.current;
    setWindows((prev) => ({
      ...prev,
      [id]: {
        ...prev[id],
        isOpen: true,
        isMinimized: false,
        zIndex: nextZ,
      },
    }));
    setFocusedWindowId(id);
  }, []);

  const initializeScenario = useCallback(
    (id: Scenario['id']) => {
      clearPendingTimers();
      const target = SCENARIOS.find((s) => s.id === id) || SCENARIOS[0];
      setScenarioId(target.id);
      setStepIndex(0);
      setTypedCount(0);
      setIsExecuting(false);
      setOverlay(null);
      setHudToasts([]);
      setScreenGlitch(false);
      setHistory(createBannerHistory(target));
      setSimState(createInitialSimState(target.id));

      const freshWins = createInitialWindows(
        window.innerWidth,
        window.innerHeight,
        target.initialWindows
      );
      zCounterRef.current = 55;
      freshWins.terminal.zIndex = 55;
      setWindows(freshWins);
      setFocusedWindowId('terminal');
      setLauncherOpen(false);
      setHasLaunchedOnce(true);
      soundEngine.playWindowOpen();

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
    },
    [clearPendingTimers]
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

  const executeCurrentCommand = useCallback(() => {
    if (isExecuting) return;

    const cmd = getScenarioCommandAtStep(activeScenario, stepIndex);
    setIsExecuting(true);
    setTypedCount(cmd.command.length);
    soundEngine.playCommandExec();

    setHistory((prev) => [
      ...prev,
      {
        id: `cmd-${cmd.id}-${Date.now()}`,
        kind: 'command',
        prompt: cmd.prompt,
        text: cmd.command,
      },
    ]);

    const baseDelay = 50;
    cmd.stdout.forEach((line, idx) => {
      const delay = line.delayMs ?? (idx + 1) * baseDelay;
      const tid = window.setTimeout(() => {
        soundEngine.playLogTick(line.level === 'err' || line.level === 'warn');
        setHistory((prev) => [
          ...prev,
          {
            id: `out-${cmd.id}-${idx}-${Date.now()}`,
            kind: 'stdout',
            text: line.text,
            level: line.level || 'info',
          },
        ]);
      }, delay);
      timersRef.current.push(tid);
    });

    const totalStreamTime = cmd.stdout.length * baseDelay + 80;

    const finishTid = window.setTimeout(() => {
      if (cmd.effect.mutateState) {
        setSimState((prev) => cmd.effect.mutateState!(prev));
      }

      if (cmd.effect.screenGlitch) {
        setScreenGlitch(true);
        const gTid = window.setTimeout(() => setScreenGlitch(false), 480);
        timersRef.current.push(gTid);
      }

      if (cmd.effect.hudToasts && cmd.effect.hudToasts.length > 0) {
        pushHudToasts(cmd.effect.hudToasts);
      }

      const toOpen = cmd.effect.openWindows || [];
      const toPulse = cmd.effect.pulseWindows || toOpen;

      if (toOpen.length > 0 || toPulse.length > 0) {
        soundEngine.playWindowOpen();
        setWindows((prev) => {
          const updated = { ...prev };
          toOpen.forEach((wid) => {
            updated[wid] = {
              ...updated[wid],
              isOpen: true,
              isMinimized: false,
              zIndex: ++zCounterRef.current,
              pulseTick: (updated[wid].pulseTick || 0) + 1,
            };
          });
          toPulse.forEach((wid) => {
            if (!toOpen.includes(wid) && updated[wid].isOpen) {
              updated[wid] = {
                ...updated[wid],
                pulseTick: (updated[wid].pulseTick || 0) + 1,
              };
            }
          });
          // Always keep terminal visible and easy to read
          updated.terminal = {
            ...updated.terminal,
            isOpen: true,
            isMinimized: false,
          };
          return updated;
        });
      }

      if (cmd.effect.overlay) {
        const ov = cmd.effect.overlay;
        const ovTid = window.setTimeout(() => {
          triggerOverlay({
            type: ov.type,
            title: ov.title,
            subtitle: ov.subtitle,
            code: ov.code,
          });
        }, ov.delayMs ?? 110);
        timersRef.current.push(ovTid);
      }

      setStepIndex((prev) => prev + 1);
      setTypedCount(0);
      setIsExecuting(false);
    }, totalStreamTime);

    timersRef.current.push(finishTid);
  }, [activeScenario, isExecuting, pushHudToasts, stepIndex, triggerOverlay]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (launcherOpen) {
        if (e.key === 'Escape' && hasLaunchedOnce) {
          e.preventDefault();
          setLauncherOpen(false);
        }
        return;
      }

      const hasModifier = e.metaKey || e.ctrlKey || e.altKey;

      if (overlay) {
        // Any key dismisses instantly; browser shortcuts (Cmd+R etc.) keep working
        if (!hasModifier) e.preventDefault();
        setOverlay(null);
        return;
      }

      if (hasModifier) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      // IME / dead keys report key="Process" or "Dead": still exactly one character per press
      const isCharKey =
        e.key.length === 1 ||
        ((e.key === 'Process' || e.key === 'Dead' || e.key === 'Unidentified') &&
          /^(Key|Digit|Numpad|Intl|Space|Minus|Equal|Bracket|Backslash|Semicolon|Quote|Backquote|Comma|Period|Slash)/.test(
            e.code
          ));

      if (isExecuting) {
        // Swallow terminal keys so Enter / Space cannot re-trigger whichever button was clicked last
        if (isCharKey || e.key === 'Enter' || e.key === 'Backspace') {
          e.preventDefault();
          e.stopPropagation();
        }
        return;
      }

      setWindows((prev) => {
        if (!prev.terminal.isOpen || prev.terminal.isMinimized) {
          return {
            ...prev,
            terminal: {
              ...prev.terminal,
              isOpen: true,
              isMinimized: false,
              zIndex: ++zCounterRef.current,
            },
          };
        }
        return prev;
      });

      const currentCmd = getScenarioCommandAtStep(activeScenario, stepIndex);

      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        executeCurrentCommand();
        return;
      }

      if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        soundEngine.playBackspace();
        setTypedCount((prev) => Math.max(0, prev - 1));
        return;
      }

      // STRICT 1 KEY = 1 CHARACTER PROGRESSION
      if (isCharKey) {
        e.preventDefault();
        e.stopPropagation();
        soundEngine.playKeystroke();
        setTypedCount((prev) => Math.min(currentCmd.command.length, prev + 1));
      }
    };

    window.addEventListener('keydown', onKeyDown, { capture: true });
    return () => window.removeEventListener('keydown', onKeyDown, { capture: true });
  }, [
    activeScenario,
    executeCurrentCommand,
    hasLaunchedOnce,
    isExecuting,
    launcherOpen,
    overlay,
    stepIndex,
  ]);

  const handleCloseWindow = useCallback((id: WindowId) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isOpen: false, isMinimized: false },
    }));
  }, []);

  const handleMinimizeWindow = useCallback((id: WindowId) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], isMinimized: true },
    }));
  }, []);

  const handleMoveWindow = useCallback((id: WindowId, x: number, y: number) => {
    setWindows((prev) => ({
      ...prev,
      [id]: { ...prev[id], x, y },
    }));
  }, []);

  const handleResizeWindow = useCallback(
    (id: WindowId, x: number, y: number, width: number, height: number) => {
      setWindows((prev) => ({
        ...prev,
        [id]: { ...prev[id], x, y, width, height },
      }));
    },
    []
  );

  const handleResetLayout = useCallback(() => {
    setWindows((prev) => {
      const openIds = (Object.keys(prev) as WindowId[]).filter(
        (k) => prev[k].isOpen && !prev[k].isMinimized
      );
      return createInitialWindows(
        window.innerWidth,
        window.innerHeight,
        openIds.length > 0 ? openIds : activeScenario.initialWindows
      );
    });
    soundEngine.playWindowOpen();
  }, [activeScenario.initialWindows]);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const renderWindowBody = (id: WindowId) => {
    switch (id) {
      case 'terminal':
        return (
          <TerminalWindow
            scenario={activeScenario}
            stepIndex={stepIndex}
            typedCount={typedCount}
            isExecuting={isExecuting}
            history={history}
            onResetScenario={() => initializeScenario(activeScenario.id)}
          />
        );
      case 'globe':
        return <GlobeModule state={simState.globe} />;
      case 'cctv':
        return (
          <CctvModule
            state={simState.cctv}
            onSelectChannel={(ch) =>
              setSimState((p) => ({ ...p, cctv: { ...p.cctv, selectedChannel: ch } }))
            }
            onToggleLoop={() => {
              soundEngine.playCommandExec();
              setSimState((p) => ({
                ...p,
                cctv: { ...p.cctv, loopInjected: !p.cctv.loopInjected },
              }));
            }}
          />
        );
      case 'biometrics':
        return (
          <BiometricsModule
            state={simState.biometrics}
            onSetPass={(passLevel) =>
              setSimState((p) => ({ ...p, biometrics: { ...p.biometrics, passLevel } }))
            }
          />
        );
      case 'radar':
        return (
          <RadarModule
            state={simState.radar}
            onChangeMode={(mode) => {
              soundEngine.playCommandExec();
              setSimState((p) => ({
                ...p,
                radar: {
                  ...p.radar,
                  mode,
                  threatCount: mode === 'DRFM_JAMMING' ? 24 : mode === 'MASTER_OVERRIDE' ? 2 : 7,
                },
              }));
            }}
          />
        );
      case 'ledger':
        return (
          <LedgerModule
            state={simState.ledger}
            onToggleTamper={() =>
              setSimState((p) => ({
                ...p,
                ledger: { ...p.ledger, tampered: !p.ledger.tampered },
              }))
            }
          />
        );
      case 'telemetry':
        return <TelemetryModule state={simState.telemetry} />;
      case 'satellite':
        return (
          <SatelliteModule
            state={simState.satellite}
            onChangeMode={(orbitMode) =>
              setSimState((p) => ({ ...p, satellite: { ...p.satellite, orbitMode } }))
            }
            onZoomChange={(zoomLevel) =>
              setSimState((p) => ({ ...p, satellite: { ...p.satellite, zoomLevel } }))
            }
          />
        );
      case 'packets':
        return (
          <PacketsModule
            state={simState.packets}
            onTriggerInject={() =>
              setSimState((p) => ({
                ...p,
                packets: {
                  ...p.packets,
                  exploitActive: !p.packets.exploitActive,
                  injectedBytes: p.packets.injectedBytes + 16384,
                },
              }))
            }
          />
        );
      case 'voice':
        return <VoiceModule state={simState.voice} />;
      case 'topology':
        return <TopologyModule state={simState.topology} />;
    }
  };

  return (
    <div className={`bw-desktop ${screenGlitch ? 'is-glitching' : ''}`}>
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
        onOpenLauncher={() => setLauncherOpen(true)}
        onSelectScenario={(id) => initializeScenario(id)}
        onTriggerTestOverlay={handleTestOverlay}
        onResetLayout={handleResetLayout}
        onToggleMute={handleToggleMute}
      />

      {/* Non-blocking cascading HUD Tactical Notifications */}
      <HudToastStack
        toasts={hudToasts}
        onDismissToast={(id) => setHudToasts((prev) => prev.filter((t) => t.id !== id))}
      />

      <main className="bw-workspace">
        {(Object.keys(windows) as WindowId[]).map((id) => {
          const win = windows[id];
          return (
            <FloatingWindow
              key={id}
              win={win}
              isFocused={focusedWindowId === id}
              icon={WINDOW_ICONS[id]}
              headerBadge={
                id === 'terminal' ? (
                  <span className="bw-win-pill">
                    {stepIndex < activeScenario.commands.length
                      ? `PHASE ${stepIndex + 1}/${activeScenario.commands.length}`
                      : `LIVE-OPS #${stepIndex + 1}`}
                  </span>
                ) : undefined
              }
              onFocus={bringToFront}
              onClose={handleCloseWindow}
              onMinimize={handleMinimizeWindow}
              onMove={handleMoveWindow}
              onResize={handleResizeWindow}
            >
              {renderWindowBody(id)}
            </FloatingWindow>
          );
        })}
      </main>

      <DockBar
        windows={windows}
        focusedWindowId={focusedWindowId}
        onSummonWindow={bringToFront}
      />

      <MissionLauncher
        isOpen={launcherOpen}
        activeScenarioId={activeScenario.id}
        onSelectScenario={initializeScenario}
        onClose={() => setLauncherOpen(false)}
        canDismiss={hasLaunchedOnce}
      />

      <FullscreenOverlay overlay={overlay} onDismiss={dismissOverlay} />
    </div>
  );
};

export default App;
