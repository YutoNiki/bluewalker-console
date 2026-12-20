import { WindowId, WindowState } from '../types/console';

export const createInitialWindows = (
  vw = typeof window !== 'undefined' ? window.innerWidth : 1440,
  vh = typeof window !== 'undefined' ? window.innerHeight : 900,
  openIds: WindowId[] = ['terminal', 'globe', 'telemetry']
): Record<WindowId, WindowState> => {
  const safeW = Math.max(vw, 1024);
  const safeH = Math.max(vh, 680);

  // Desktop usable area: topbar = 48px, bottom dock = 64px
  const topOffset = 58;
  const usableH = safeH - topOffset - 72;

  const leftColW = Math.min(650, Math.floor(safeW * 0.45));
  const rightColX = Math.min(safeW - 500, leftColW + 28);
  const rightColW = Math.max(440, Math.min(660, safeW - rightColX - 18));

  const termH = Math.min(430, Math.max(300, Math.floor(usableH * 0.56)));
  const bottomY = topOffset + termH + 12;
  const bottomH = Math.max(230, usableH - termH - 12);

  const halfRightH = Math.max(250, Math.floor((usableH - 12) / 2));

  const isOpen = (id: WindowId) => openIds.includes(id);

  return {
    terminal: {
      id: 'terminal',
      title: 'BW-TTY // TACTICAL SHELL',
      subtitle: 'PTS/0 • ENCRYPTED SSH-ED25519',
      isOpen: isOpen('terminal'),
      isMinimized: false,
      x: 16,
      y: topOffset,
      width: leftColW,
      height: termH,
      minWidth: 420,
      minHeight: 240,
      zIndex: 30,
      accent: 'cyan',
    },
    globe: {
      id: 'globe',
      title: 'GLOBAL THREAT & ROUTING MAP',
      subtitle: '3D BGP / C2 GREAT-CIRCLE TELEMETRY',
      isOpen: isOpen('globe'),
      isMinimized: false,
      x: rightColX,
      y: topOffset,
      width: rightColW,
      height: halfRightH,
      minWidth: 360,
      minHeight: 240,
      zIndex: 24,
      accent: 'cyan',
    },
    telemetry: {
      id: 'telemetry',
      title: 'SYS TELEMETRY // CRYPTO • FFT • FW',
      subtitle: 'SPECTRUM ANALYZER & PORT MATRIX',
      isOpen: isOpen('telemetry'),
      isMinimized: false,
      x: 16,
      y: bottomY,
      width: leftColW,
      height: bottomH,
      minWidth: 380,
      minHeight: 210,
      zIndex: 22,
      accent: 'amber',
    },
    cctv: {
      id: 'cctv',
      title: 'CCTV SURVEILLANCE MATRIX [4CH]',
      subtitle: 'RTSP ONVIF LIVE INTERCEPT',
      isOpen: isOpen('cctv'),
      isMinimized: false,
      x: rightColX,
      y: topOffset + halfRightH + 12,
      width: rightColW,
      height: halfRightH,
      minWidth: 380,
      minHeight: 250,
      zIndex: 25,
      accent: 'emerald',
    },
    biometrics: {
      id: 'biometrics',
      title: 'SUPER-RESOLUTION BIOMETRICS',
      subtitle: 'ESRGAN 3-PASS • 68-PT ARCFACE MATCH',
      isOpen: isOpen('biometrics'),
      isMinimized: false,
      x: Math.max(40, Math.floor(safeW * 0.5 - 270)),
      y: Math.max(topOffset + 14, Math.floor(safeH * 0.14)),
      width: 560,
      height: 430,
      minWidth: 440,
      minHeight: 340,
      zIndex: 26,
      accent: 'emerald',
    },
    radar: {
      id: 'radar',
      title: 'HQ-9 / HT-233 TACTICAL RADAR',
      subtitle: 'PHASED ARRAY FCR • DRFM EW CONSOLE',
      isOpen: isOpen('radar'),
      isMinimized: false,
      x: Math.max(36, rightColX - 30),
      y: Math.max(topOffset + 20, topOffset + halfRightH - 30),
      width: Math.min(540, rightColW),
      height: 400,
      minWidth: 360,
      minHeight: 310,
      zIndex: 27,
      accent: 'crimson',
    },
    ledger: {
      id: 'ledger',
      title: 'SWIFT MT103 LEDGER DIFF VIEWER',
      subtitle: 'SETTLEMENT QUEUE • HSM SHA-256 TAMPER',
      isOpen: isOpen('ledger'),
      isMinimized: false,
      x: Math.max(32, rightColX - 40),
      y: Math.max(topOffset + 16, Math.floor(safeH * 0.16)),
      width: Math.min(620, rightColW + 40),
      height: 430,
      minWidth: 450,
      minHeight: 320,
      zIndex: 28,
      accent: 'amber',
    },
  };
};
