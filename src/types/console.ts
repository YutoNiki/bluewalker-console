export type WindowId =
  | 'terminal'
  | 'globe'
  | 'cctv'
  | 'biometrics'
  | 'radar'
  | 'ledger'
  | 'telemetry'
  | 'satellite'
  | 'packets'
  | 'voice'
  | 'topology';

// grid: aligned tiles / focus: one dominant stage + live thumbnails / cascade: fanned stack / free: manual
export type LayoutMode = 'grid' | 'focus' | 'cascade' | 'free';

export type OverlayStyle =
  | 'ALERT'
  | 'PASSED'
  | 'BREACH'
  | 'SATELLITE_LOCK'
  | 'TRACE_EVADED'
  | 'EMP_JAM';

export interface OverlayPayload {
  id: number;
  type: OverlayStyle;
  title: string;
  subtitle: string;
  code: string;
}

export interface HudNotification {
  id: number;
  tag: string;
  message: string;
  accent: 'cyan' | 'amber' | 'crimson' | 'emerald';
}

export interface WindowState {
  id: WindowId;
  title: string;
  subtitle: string;
  isOpen: boolean;
  isMinimized: boolean;
  x: number;
  y: number;
  width: number;
  height: number;
  minWidth: number;
  minHeight: number;
  zIndex: number;
  accent: 'cyan' | 'amber' | 'crimson' | 'emerald';
  pulseTick?: number; // Increments when a command updates/animates this window
  layoutTick?: number; // Increments when the layout engine moves this window (drives the glide animation)
  openedAt?: number; // Monotonic open order, keeps auto-layouts stable
  userPlaced?: boolean; // Dragged or resized by hand: auto-layouts leave it alone until re-tiled
  role?: 'stage' | 'rail'; // FOCUS mode only
}

export interface ModuleSimulationState {
  globe: {
    activeArcSet: 'marubishi' | 'silent_night' | 'hq9' | 'baku';
    lockedTarget: string | null;
    packetSurge: boolean;
  };
  cctv: {
    loopInjected: boolean;
    selectedChannel: number | null;
    alertChannel: number | null;
  };
  biometrics: {
    passLevel: 0 | 1 | 2 | 3;
    subjectName: string;
    subjectCode: string;
    /** Similarity (%) the subject reaches on the last pass */
    matchScore: number;
  };
  radar: {
    mode: 'SCANNING' | 'TRACK_LOCK' | 'DRFM_JAMMING' | 'MASTER_OVERRIDE';
    threatCount: number;
  };
  ledger: {
    tampered: boolean;
    animating: boolean;
    amountBefore: number;
    amountAfter: number;
    txId: string;
    hashBefore: string;
    hashAfter: string;
  };
  telemetry: {
    decryptProgress: number;
    decryptActive: boolean;
    breachedPorts: number[];
    signalSpike: boolean;
  };
  satellite: {
    orbitMode: 'OPTICAL_KH11' | 'SAR_SYNTHETIC' | 'THERMAL_IR';
    zoomLevel: number; // 1.0 .. 4.5
    lockedCoords: string;
    targetLabel: string;
    scanning: boolean;
  };
  packets: {
    exploitActive: boolean;
    payloadName: string;
    ropAddress: string;
    injectedBytes: number;
    corruptionAlert: boolean;
  };
  voice: {
    interceptActive: boolean;
    frequencyMhz: string;
    callerA: string;
    callerB: string;
    decryptPct: number;
    transcriptLines: Array<{ speaker: string; text: string; lang: string }>;
  };
  topology: {
    compromisedCount: number; // 1..7 nodes compromised progressively
    activeEdgeIndex: number;
    clusterName: string;
  };
}

export interface CommandEffect {
  openWindows?: WindowId[];
  pulseWindows?: WindowId[];
  hudToasts?: Array<{
    tag: string;
    message: string;
    accent: 'cyan' | 'amber' | 'crimson' | 'emerald';
  }>;
  screenGlitch?: boolean;
  overlay?: {
    type: OverlayStyle;
    title: string;
    subtitle: string;
    code: string;
    delayMs?: number;
  };
  mutateState?: (prev: ModuleSimulationState) => ModuleSimulationState;
}

/** MITRE ATT&CK mapping (T1xxx = Enterprise, T0xxx = ICS matrix) */
export interface KillChainTag {
  tactic: string;
  technique: string;
}

export interface ScenarioCommand {
  id: string;
  stepLabel: string;
  killChain: KillChainTag;
  prompt: string;
  command: string;
  stdout: Array<{
    text: string;
    level?: 'info' | 'ok' | 'warn' | 'err' | 'dim' | 'highlight';
    delayMs?: number;
  }>;
  effect: CommandEffect;
}

export interface Scenario {
  id: 'marubishi' | 'silent_night' | 'hq9' | 'baku';
  codename: string;
  jpTitle: string;
  region: string;
  threatLevel: 'CRITICAL' | 'HIGH' | 'EXTREME';
  clearance: string;
  summary: string;
  objectives: string[];
  accentColor: string;
  initialWindows: WindowId[];
  commands: ScenarioCommand[];
}
