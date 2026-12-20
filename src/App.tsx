import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Database,
  Globe,
  Radar,
  ScanFace,
  TerminalSquare,
} from 'lucide-react';
import { soundEngine } from './audio/soundEngine';
import { DockBar } from './components/DockBar';
import { FloatingWindow } from './components/FloatingWindow';
import { FullscreenOverlay } from './components/FullscreenOverlay';
import { MissionLauncher } from './components/MissionLauncher';
import { TerminalHistoryEntry, TerminalWindow } from './components/TerminalWindow';
import { TopBar } from './components/TopBar';
import { BiometricsModule } from './components/modules/BiometricsModule';
import { CctvModule } from './components/modules/CctvModule';
import { GlobeModule } from './components/modules/GlobeModule';
import { LedgerModule } from './components/modules/LedgerModule';
import { RadarModule } from './components/modules/RadarModule';
import { TelemetryModule } from './components/modules/TelemetryModule';
import { createInitialSimState, SCENARIOS } from './data/scenarios';
import { createInitialWindows } from './data/windowDefaults';
import {
  ModuleSimulationState,
  OverlayPayload,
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
      text: `[SYS] CLEARANCE: ${scenario.clearance} | REGION: ${scenario.region}`,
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
  const zCounterRef = useRef<number>(40);
  const [focusedWindowId, setFocusedWindowId] = useState<WindowId | null>('terminal');

  // Terminal progression state
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [typedCount, setTypedCount] = useState<number>(0);
  const [isExecuting, setIsExecuting] = useState<boolean>(false);
  const [history, setHistory] = useState<TerminalHistoryEntry[]>(() =>
    createBannerHistory(SCENARIOS[0])
  );

  // Rich GUI Module Simulation state
  const [simState, setSimState] = useState<ModuleSimulationState>(() =>
    createInitialSimState('marubishi')
  );

  // Fullscreen ALERT / PASSED Overlay state
  const [overlay, setOverlay] = useState<OverlayPayload | null>(null);
  const timersRef = useRef<number[]>([]);

  const clearPendingTimers = useCallback(() => {
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
  }, []);

  useEffect(() => {
    return () => clearPendingTimers();
  }, [clearPendingTimers]);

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
      setHistory(createBannerHistory(target));
      setSimState(createInitialSimState(target.id));

      const freshWins = createInitialWindows(
        window.innerWidth,
        window.innerHeight,
        target.initialWindows
      );
      zCounterRef.current = 45;
      freshWins.terminal.zIndex = 45;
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
    if (payload.type === 'ALERT') {
      soundEngine.playAlertKlaxon();
    } else {
      soundEngine.playPassedChord();
    }
    setOverlay({
      ...payload,
      id: Date.now() + Math.random(),
    });
  }, []);

  const executeCurrentCommand = useCallback(() => {
    if (isExecuting) return;
    if (stepIndex >= activeScenario.commands.length) return;

    const cmd = activeScenario.commands[stepIndex];
    setIsExecuting(true);
    setTypedCount(cmd.command.length);
    soundEngine.playCommandExec();

    // Record executed full command line into terminal history
    setHistory((prev) => [
      ...prev,
      {
        id: `cmd-${cmd.id}-${Date.now()}`,
        kind: 'command',
        prompt: cmd.prompt,
        text: cmd.command,
      },
    ]);

    // Stream stdout lines sequentially
    const baseDelay = 55;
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

    const totalStreamTime = cmd.stdout.length * baseDelay + 90;

    // Trigger synced GUI popups, simulation state updates, and fullscreen overlay
    const finishTid = window.setTimeout(() => {
      if (cmd.effect.mutateState) {
        setSimState((prev) => cmd.effect.mutateState!(prev));
      }

      if (cmd.effect.openWindows && cmd.effect.openWindows.length > 0) {
        soundEngine.playWindowOpen();
        setWindows((prev) => {
          const updated = { ...prev };
          cmd.effect.openWindows!.forEach((wid) => {
            updated[wid] = {
              ...updated[wid],
              isOpen: true,
              isMinimized: false,
              zIndex: ++zCounterRef.current,
            };
          });
          // Ensure terminal remains open and unminimized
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
        }, ov.delayMs ?? 120);
        timersRef.current.push(ovTid);
      }

      setStepIndex((prev) => prev + 1);
      setTypedCount(0);
      setIsExecuting(false);
    }, totalStreamTime);

    timersRef.current.push(finishTid);
  }, [activeScenario, isExecuting, stepIndex, triggerOverlay]);

  // Global focus-independent keydown engine (capture phase prevents focused button Space/Enter hijacking)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Allow ESC to close Mission Launcher if already launched once
      if (launcherOpen) {
        if (e.key === 'Escape' && hasLaunchedOnce) {
          e.preventDefault();
          setLauncherOpen(false);
        }
        return;
      }

      // Immediate overlay dismissal on any key press
      if (overlay) {
        e.preventDefault();
        setOverlay(null);
        return;
      }

      // Ignore system/browser shortcuts (Cmd+R, Ctrl+C, Alt+Tab, etc.)
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Ignore if typing inside an explicit form control like <select>
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      if (isExecuting) return;

      // Ensure terminal window is visible when user interacts via keyboard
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

      const isComplete = stepIndex >= activeScenario.commands.length;
      if (isComplete) {
        if (e.key === 'r' || e.key === 'R') {
          e.preventDefault();
          initializeScenario(activeScenario.id);
        }
        return;
      }

      const currentCmd = activeScenario.commands[stepIndex];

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

      // STRICT 1 KEY = 1 CHARACTER PROGRESSION for any printable key
      if (e.key.length === 1) {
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
    initializeScenario,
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
      const reset = createInitialWindows(
        window.innerWidth,
        window.innerHeight,
        openIds.length > 0 ? openIds : activeScenario.initialWindows
      );
      return reset;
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
    }
  };

  return (
    <div className="bw-desktop">
      {/* Ambient Background Tactical Grid & Watermark */}
      <div className="bw-bg-grid" aria-hidden="true" />
      <div className="bw-bg-vignette" aria-hidden="true" />
      <div className="bw-bg-watermark" aria-hidden="true">
        <div className="bw-wm-emblem">BLUEWALKER</div>
        <div className="bw-wm-sub">AUTONOMOUS TACTICAL CYBER-WARFARE ENVIRONMENT // {activeScenario.codename}</div>
      </div>

      {/* Top System Bar */}
      <TopBar
        activeScenario={activeScenario}
        muted={muted}
        onOpenLauncher={() => setLauncherOpen(true)}
        onSelectScenario={(id) => initializeScenario(id)}
        onTriggerTestAlert={() =>
          triggerOverlay({
            type: 'ALERT',
            title: 'INTRUSION ALERT',
            subtitle: 'HOSTILE SOC COUNTER-TRACE DETECTED // FIREWALL BREACH',
            code: 'TEST_ALERT_0xFF',
          })
        }
        onTriggerTestPassed={() =>
          triggerOverlay({
            type: 'PASSED',
            title: 'ACCESS GRANTED',
            subtitle: 'SYSTEM OVERRIDE COMPLETE // ROOT PRIVILEGE VERIFIED',
            code: 'TEST_PASSED_0x00',
          })
        }
        onResetLayout={handleResetLayout}
        onToggleMute={handleToggleMute}
      />

      {/* Floating Window Workspace */}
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
                    STEP {Math.min(stepIndex + 1, activeScenario.commands.length)}/
                    {activeScenario.commands.length}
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

      {/* Bottom Tactical Dock */}
      <DockBar
        windows={windows}
        focusedWindowId={focusedWindowId}
        onSummonWindow={bringToFront}
      />

      {/* Boot / Switchable Mission Launcher */}
      <MissionLauncher
        isOpen={launcherOpen}
        activeScenarioId={activeScenario.id}
        onSelectScenario={initializeScenario}
        onClose={() => setLauncherOpen(false)}
        canDismiss={hasLaunchedOnce}
      />

      {/* Fullscreen Red ALERT / Green PASSED Cinematic Overlay */}
      <FullscreenOverlay overlay={overlay} onDismiss={() => setOverlay(null)} />
    </div>
  );
};

export default App;
