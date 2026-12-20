export type WindowId =
  | 'terminal'
  | 'globe'
  | 'cctv'
  | 'biometrics'
  | 'radar'
  | 'ledger'
  | 'telemetry';

export type OverlayType = 'ALERT' | 'PASSED' | null;

export interface OverlayPayload {
  id: number;
  type: 'ALERT' | 'PASSED';
  title: string;
  subtitle: string;
  code: string;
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
}

export interface ModuleSimulationState {
  globe: {
    activeArcSet: 'marubishi' | 'silent_night' | 'hq9' | 'baku';
    lockedTarget: string | null;
    packetSurge: boolean;
  };
  cctv: {
    loopInjected: boolean;
    selectedChannel: number | null; // null = 4-split matrix, 0..3 = zoomed channel
    alertChannel: number | null;
  };
  biometrics: {
    passLevel: 0 | 1 | 2 | 3; // 0 = raw low-res mosaic, 1..3 = progressive ESRGAN super-res
    isScanning: boolean;
    subjectName: string;
    subjectCode: string;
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
}

export interface CommandEffect {
  openWindows?: WindowId[];
  focusTerminalAfter?: boolean;
  overlay?: {
    type: 'ALERT' | 'PASSED';
    title: string;
    subtitle: string;
    code: string;
    delayMs?: number;
  };
  mutateState?: (prev: ModuleSimulationState) => ModuleSimulationState;
}

export interface ScenarioCommand {
  id: string;
  stepLabel: string;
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
