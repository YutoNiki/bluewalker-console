import type { LayoutMode, WindowId, WindowState } from '../types/console';

// Pure window-arrangement engine: (windows, mode, viewport) -> windows. No DOM, no React.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type WindowMap = Record<WindowId, WindowState>;

export interface ArrangeOptions {
  vw: number;
  vh: number;
  /** FOCUS mode: which popup owns the stage */
  stageId?: WindowId | null;
  /** FREE mode: windows that were just summoned and still need a spot */
  justOpened?: WindowId[];
}

const TOPBAR_H = 46;
const KILLCHAIN_H = 34;
const MARGIN = 10;
const GAP = 8;
const DOCK_RESERVE = 66;
/** On a workspace narrower than this the shell sits on top instead of on the left */
const NARROW = 760;

/** Top edge of the desktop area. Title bars can never be dragged above this line. */
export const WORKSPACE_TOP = TOPBAR_H + KILLCHAIN_H;

interface TilePreference {
  minW: number;
  minH: number;
  aspect: number;
}

// Comfortable (not hard) tile sizes. Manual resizing is still bounded by WindowState.minWidth/minHeight.
const TILE_PREFS: Record<WindowId, TilePreference> = {
  terminal: { minW: 470, minH: 300, aspect: 1.3 },
  globe: { minW: 320, minH: 250, aspect: 1.35 },
  cctv: { minW: 330, minH: 250, aspect: 1.5 },
  biometrics: { minW: 390, minH: 260, aspect: 1.5 },
  radar: { minW: 310, minH: 280, aspect: 1.15 },
  ledger: { minW: 420, minH: 260, aspect: 1.6 },
  telemetry: { minW: 350, minH: 240, aspect: 1.55 },
  satellite: { minW: 330, minH: 250, aspect: 1.4 },
  packets: { minW: 360, minH: 210, aspect: 1.7 },
  voice: { minW: 340, minH: 220, aspect: 1.6 },
  topology: { minW: 340, minH: 230, aspect: 1.55 },
};

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

export function workspaceRect(vw: number, vh: number): Rect {
  const y = WORKSPACE_TOP + GAP;
  return {
    x: MARGIN,
    y,
    width: Math.max(vw, 480) - MARGIN * 2,
    height: Math.max(vh, 540) - y - DOCK_RESERVE,
  };
}

export const isVisible = (w: WindowState) => w.isOpen && !w.isMinimized;

export function overlapArea(a: Rect, b: Rect): number {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? w * h : 0;
}

/** Cuts [start, start+size] into `n` gap-separated spans whose outer edges land exactly on the bounds. */
function spans(start: number, size: number, n: number): Array<[number, number]> {
  const unit = (size - GAP * (n - 1)) / n;
  return Array.from({ length: n }, (_, i) => {
    const a = Math.round(start + i * (unit + GAP));
    const b = Math.round(start + i * (unit + GAP) + unit);
    return [a, b - a];
  });
}

/** Columns with `counts[i]` stacked tiles each */
function splitColumns(area: Rect, counts: number[]): Rect[] {
  return spans(area.x, area.width, counts.length).flatMap(([x, width], c) =>
    spans(area.y, area.height, counts[c]).map(([y, height]) => ({ x, y, width, height }))
  );
}

/** Rows with `counts[i]` side-by-side tiles each */
function splitRows(area: Rect, counts: number[]): Rect[] {
  return spans(area.y, area.height, counts.length).flatMap(([y, height], r) =>
    spans(area.x, area.width, counts[r]).map(([x, width]) => ({ x, y, width, height }))
  );
}

/** Every way we are willing to cut `area` into `n` aligned tiles */
function tileVariants(area: Rect, n: number): Rect[][] {
  if (n === 0) return [[]];
  const out: Rect[][] = [];
  for (let lanes = 1; lanes <= Math.min(n, 5); lanes++) {
    const base = Math.floor(n / lanes);
    const extra = n % lanes;
    const heavyLast = Array.from({ length: lanes }, (_, i) => base + (i >= lanes - extra ? 1 : 0));
    const orders = extra === 0 ? [heavyLast] : [heavyLast, [...heavyLast].reverse()];
    orders.forEach((counts) => {
      out.push(splitColumns(area, counts));
      if (lanes > 1) out.push(splitRows(area, counts));
    });
  }
  return out;
}

function slotCost(id: WindowId, slot: Rect, current: Rect | null, diag: number): number {
  const pref = TILE_PREFS[id];
  const cramped =
    5 * Math.max(0, pref.minW / slot.width - 1) + 5 * Math.max(0, pref.minH / slot.height - 1);
  const shape = 0.5 * Math.log(slot.width / slot.height / pref.aspect) ** 2;
  // Prefer keeping a window near where the operator last saw it
  const travel = current
    ? (0.3 *
        Math.hypot(
          current.x + current.width / 2 - (slot.x + slot.width / 2),
          current.y + current.height / 2 - (slot.y + slot.height / 2)
        )) /
      diag
    : 0;
  return cramped + shape + travel;
}

/** Hungarian algorithm (square cost matrix): returns the column assigned to every row */
function assignSlots(cost: number[][]): number[] {
  const n = cost.length;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(n + 1).fill(0);
  const p = new Array<number>(n + 1).fill(0);
  const way = new Array<number>(n + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const minv = new Array<number>(n + 1).fill(Infinity);
    const used = new Array<boolean>(n + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= n; j++) {
        if (used[j]) continue;
        const cur = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (cur < minv[j]) {
          minv[j] = cur;
          way[j] = j0;
        }
        if (minv[j] < delta) {
          delta = minv[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= n; j++) {
        if (used[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          minv[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = way[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }
  const result = new Array<number>(n).fill(0);
  for (let j = 1; j <= n; j++) result[p[j] - 1] = j - 1;
  return result;
}

type Placement = Partial<Record<WindowId, Rect>>;

function placeInSlots(
  ids: WindowId[],
  slots: Rect[],
  current: (id: WindowId) => Rect | null,
  diag: number
): { placement: Placement; cost: number } {
  const matrix = ids.map((id) => slots.map((s) => slotCost(id, s, current(id), diag)));
  const pick = assignSlots(matrix);
  const placement: Placement = {};
  let cost = 0;
  ids.forEach((id, i) => {
    placement[id] = slots[pick[i]];
    cost += matrix[i][pick[i]];
  });
  return { placement, cost: cost / Math.max(1, ids.length) };
}

function terminalCost(slot: Rect, ws: Rect, popups: number): number {
  const pref = TILE_PREFS.terminal;
  const share = (slot.width * slot.height) / (ws.width * ws.height);
  const wanted = clamp(1.6 / (popups + 1.6), 0.21, 0.5);
  return (
    6 * Math.max(0, pref.minW / slot.width - 1) +
    6 * Math.max(0, pref.minH / slot.height - 1) +
    0.3 * Math.log(slot.width / slot.height / pref.aspect) ** 2 +
    0.55 * Math.log(share / wanted) ** 2
  );
}

/** Uneven tiles read as clutter */
function unevenness(slots: Rect[]): number {
  if (slots.length < 2) return 0;
  const logs = slots.map((s) => Math.log(s.width * s.height));
  const mean = sum(logs) / logs.length;
  return (0.45 * sum(logs.map((l) => (l - mean) ** 2))) / logs.length;
}

function soloTerminal(ws: Rect): Rect {
  const width = Math.min(ws.width, 1080);
  const height = Math.min(ws.height, 660);
  return {
    x: Math.round(ws.x + (ws.width - width) / 2),
    y: Math.round(ws.y + (ws.height - height) / 2),
    width: Math.round(width),
    height: Math.round(height),
  };
}

/** GRID: shell anchored left (or on top for narrow viewports), every popup in an aligned tile */
function gridLayout(
  ids: WindowId[],
  ws: Rect,
  withTerminal: boolean,
  current: (id: WindowId) => Rect | null
): Placement {
  const n = ids.length;
  const diag = Math.hypot(ws.width, ws.height);
  if (n === 0) return withTerminal ? { terminal: soloTerminal(ws) } : {};

  interface Candidate {
    terminal: Rect | null;
    slots: Rect[];
    rough: number;
  }
  const candidates: Candidate[] = [];
  const consider = (terminal: Rect | null, slots: Rect[]) => {
    let rough = unevenness(slots) + (terminal ? terminalCost(terminal, ws, n) : 0);
    ids.forEach((id) => {
      rough += sum(slots.map((s) => slotCost(id, s, null, diag))) / (n * n);
    });
    candidates.push({ terminal, slots, rough });
  };

  if (!withTerminal) {
    tileVariants(ws, n).forEach((slots) => consider(null, slots));
  } else {
    // Shell in the left column, optionally sharing it with up to two popups
    [0.3, 0.34, 0.38, 0.42, 0.46].forEach((f) => {
      const tw = Math.round(clamp(ws.width * f, 360, 780));
      const right: Rect = { x: ws.x + tw + GAP, y: ws.y, width: ws.width - tw - GAP, height: ws.height };
      if (right.width < 260) return;
      for (let under = 0; under <= Math.min(2, n - 1); under++) {
        const th = under === 0 ? ws.height : Math.round((ws.height - GAP) * 0.58);
        const terminal: Rect = { x: ws.x, y: ws.y, width: tw, height: th };
        const below: Rect = { x: ws.x, y: ws.y + th + GAP, width: tw, height: ws.height - th - GAP };
        const lower = under === 0 ? [] : splitRows(below, [under]);
        tileVariants(right, n - under).forEach((slots) => consider(terminal, [...lower, ...slots]));
      }
    });
    // Shell on top: only competitive when the viewport is narrow or portrait
    [0.36, 0.44].forEach((f) => {
      const th = Math.round(ws.height * f);
      const terminal: Rect = { x: ws.x, y: ws.y, width: ws.width, height: th };
      const below: Rect = { x: ws.x, y: ws.y + th + GAP, width: ws.width, height: ws.height - th - GAP };
      tileVariants(below, n).forEach((slots) => consider(terminal, slots));
    });
  }

  candidates.sort((a, b) => a.rough - b.rough);
  let best: { cost: number; placement: Placement } | null = null;
  candidates.slice(0, 10).forEach((c) => {
    const { placement, cost } = placeInSlots(ids, c.slots, current, diag);
    const total = cost + unevenness(c.slots) + (c.terminal ? terminalCost(c.terminal, ws, n) : 0);
    if (!best || total < best.cost) {
      best = {
        cost: total,
        placement: c.terminal ? { ...placement, terminal: c.terminal } : placement,
      };
    }
  });
  return best!.placement;
}

/** Thumbnails along the bottom: a second row once a single one would turn them into slivers */
const railRows = (m: number, width: number) => (width / m < 100 ? [Math.ceil(m / 2), Math.floor(m / 2)] : [m]);

/** FOCUS: shell + one dominant stage, everything else becomes a live thumbnail rail */
function focusLayout(
  ids: WindowId[],
  stage: WindowId,
  ws: Rect,
  withTerminal: boolean,
  current: (id: WindowId) => Rect | null
): Placement {
  const rail = ids.filter((id) => id !== stage);
  const m = rail.length;
  const diag = Math.hypot(ws.width, ws.height);
  const placement: Placement = {};
  const stacked = withTerminal && ws.width < NARROW;
  const tw = !withTerminal ? 0 : stacked ? ws.width : Math.round(clamp(ws.width * 0.36, 360, 700));

  // Few thumbnails: tuck them under the shell. Many: full-width film strip along the bottom.
  if (withTerminal && !stacked && m <= 4) {
    const rows = m === 0 ? 0 : m <= 2 ? 1 : 2;
    const railH = rows === 0 ? 0 : Math.round(ws.height * (rows === 1 ? 0.3 : 0.42));
    const th = rows === 0 ? ws.height : ws.height - railH - GAP;
    placement.terminal = { x: ws.x, y: ws.y, width: tw, height: th };
    placement[stage] = { x: ws.x + tw + GAP, y: ws.y, width: ws.width - tw - GAP, height: ws.height };
    if (m > 0) {
      const area: Rect = { x: ws.x, y: ws.y + th + GAP, width: tw, height: railH };
      const counts = m <= 2 ? [m] : [2, m - 2];
      Object.assign(placement, placeInSlots(rail, splitRows(area, counts), current, diag).placement);
    }
    return placement;
  }

  const counts = m === 0 ? [] : railRows(m, ws.width);
  const rowH = stacked ? clamp(ws.height * 0.13, 84, 130) : clamp(ws.height * 0.21, 116, 210);
  const railH = Math.round(rowH * counts.length);
  const topH = m === 0 ? ws.height : ws.height - railH - GAP;
  const shellH = stacked ? Math.round(ws.height * 0.36) : topH;
  if (withTerminal) placement.terminal = { x: ws.x, y: ws.y, width: tw, height: shellH };
  const sx = withTerminal && !stacked ? ws.x + tw + GAP : ws.x;
  const sy = stacked ? ws.y + shellH + GAP : ws.y;
  placement[stage] = { x: sx, y: sy, width: ws.x + ws.width - sx, height: ws.y + topH - sy };
  if (m > 0) {
    const area: Rect = { x: ws.x, y: ws.y + topH + GAP, width: ws.width, height: railH };
    Object.assign(placement, placeInSlots(rail, splitRows(area, counts), current, diag).placement);
  }
  return placement;
}

/** CASCADE: shell on the left, popups fanned out so every title bar stays readable */
function cascadeLayout(ids: WindowId[], ws: Rect, withTerminal: boolean): Placement {
  const placement: Placement = {};
  const n = ids.length;
  if (n === 0) return withTerminal ? { terminal: soloTerminal(ws) } : {};
  let x0 = ws.x;
  let y0 = ws.y;
  if (withTerminal && ws.width < NARROW) {
    placement.terminal = { x: ws.x, y: ws.y, width: ws.width, height: Math.round(ws.height * 0.38) };
    y0 += placement.terminal.height + GAP;
  } else if (withTerminal) {
    placement.terminal = { x: ws.x, y: ws.y, width: Math.round(clamp(ws.width * 0.36, 360, 700)), height: ws.height };
    x0 += placement.terminal.width + GAP;
  }

  const areaW = ws.x + ws.width - x0;
  const areaH = ws.y + ws.height - y0;
  const steps = Math.max(1, n - 1);
  const dy = Math.min(38, Math.max(24, (areaH - 300) / steps));
  const dx = Math.min(30, Math.max(8, (areaW - 420) / steps));
  const width = Math.round(Math.min(areaW - dx * (n - 1), 900));
  const height = Math.round(Math.min(areaH - dy * (n - 1), 640));
  // Center the fan in whatever room is left
  const ox = x0 + (areaW - width - dx * (n - 1)) / 2;
  const oy = y0 + (areaH - height - dy * (n - 1)) / 2;
  ids.forEach((id, i) => {
    placement[id] = { x: Math.round(ox + dx * i), y: Math.round(oy + dy * i), width, height };
  });
  return placement;
}

/** When the operator parked the shell somewhere, tiles use the largest strip beside it */
function areaBeside(ws: Rect, obstacle: Rect): Rect {
  const right = ws.x + ws.width;
  const bottom = ws.y + ws.height;
  const strips: Rect[] = [
    { x: ws.x, y: ws.y, width: obstacle.x - GAP - ws.x, height: ws.height },
    { x: obstacle.x + obstacle.width + GAP, y: ws.y, width: right - obstacle.x - obstacle.width - GAP, height: ws.height },
    { x: ws.x, y: ws.y, width: ws.width, height: obstacle.y - GAP - ws.y },
    { x: ws.x, y: obstacle.y + obstacle.height + GAP, width: ws.width, height: bottom - obstacle.y - obstacle.height - GAP },
  ].filter((r) => r.width > 300 && r.height > 220);
  strips.sort((a, b) => b.width * b.height - a.width * a.height);
  const best = strips[0];
  return best && best.width * best.height > ws.width * ws.height * 0.38 ? best : ws;
}

/** FREE: least-covered spot for a summoned window; covering the shell is penalized hardest */
function findOpenSpot(want: Rect, terminal: Rect | null, others: Rect[], ws: Rect): Rect {
  const width = Math.min(want.width, ws.width);
  const height = Math.min(want.height, ws.height);
  const score = (x: number, y: number) => {
    const r: Rect = { x, y, width, height };
    const covered = sum(others.map((o) => overlapArea(r, o)));
    const shell = terminal ? overlapArea(r, terminal) * 6 : 0;
    return covered + shell + Math.hypot(x - want.x, y - want.y) * 18;
  };
  const maxX = ws.x + ws.width - width;
  const maxY = ws.y + ws.height - height;
  let best = { x: clamp(want.x, ws.x, maxX), y: clamp(want.y, ws.y, maxY) };
  let bestScore = score(best.x, best.y);
  for (let x = ws.x; x <= maxX + 23; x += 24) {
    for (let y = ws.y; y <= maxY + 23; y += 24) {
      const cx = Math.min(x, maxX);
      const cy = Math.min(y, maxY);
      const s = score(cx, cy);
      if (s < bestScore) {
        bestScore = s;
        best = { x: cx, y: cy };
      }
    }
  }
  return { x: Math.round(best.x), y: Math.round(best.y), width, height };
}

/** Keeps a title bar reachable after the viewport shrinks */
function clampIntoView(r: Rect, vw: number, vh: number): Rect {
  return {
    ...r,
    x: clamp(r.x, 140 - r.width, Math.max(0, vw - 140)),
    y: clamp(r.y, WORKSPACE_TOP, Math.max(WORKSPACE_TOP, vh - 110)),
  };
}

export function arrangeWindows(wins: WindowMap, mode: LayoutMode, opts: ArrangeOptions): WindowMap {
  const ws = workspaceRect(opts.vw, opts.vh);
  const all = Object.keys(wins) as WindowId[];
  const visible = all.filter((id) => isVisible(wins[id]));
  const rectOf = (id: WindowId): Rect => ({
    x: wins[id].x,
    y: wins[id].y,
    width: wins[id].width,
    height: wins[id].height,
  });

  let placement: Placement = {};
  let stage: WindowId | null = null;

  if (mode === 'free') {
    const fresh = new Set(opts.justOpened ?? []);
    const settled = visible.filter((id) => !fresh.has(id));
    const terminal = settled.includes('terminal') ? rectOf('terminal') : null;
    const others = settled.filter((id) => id !== 'terminal').map(rectOf);
    settled.forEach((id) => {
      placement[id] = clampIntoView(rectOf(id), opts.vw, opts.vh);
    });
    visible
      .filter((id) => fresh.has(id))
      .forEach((id) => {
        const spot = findOpenSpot(rectOf(id), terminal, others, ws);
        placement[id] = spot;
        others.push(spot);
      });
  } else {
    // Hand-placed windows stay exactly where the operator put them (as long as they are reachable)
    const managed = visible.filter((id) => !wins[id].userPlaced);
    const popups: WindowId[] = managed
      .filter((id) => id !== 'terminal')
      .sort((a, b) => (wins[a].openedAt ?? 0) - (wins[b].openedAt ?? 0));
    const withTerminal = managed.includes('terminal');
    const parked = !withTerminal && visible.includes('terminal');
    const area = parked ? areaBeside(ws, rectOf('terminal')) : ws;
    // A window that has never been laid out has no meaningful "previous" position
    const current = (id: WindowId) => ((wins[id].layoutTick ?? 0) > 0 ? rectOf(id) : null);

    if (mode === 'focus' && popups.length > 0) {
      stage =
        opts.stageId && popups.includes(opts.stageId) ? opts.stageId : popups[popups.length - 1];
      placement = focusLayout(popups, stage, area, withTerminal, current);
    } else if (mode === 'cascade') {
      const byDepth = [...popups].sort((a, b) => wins[a].zIndex - wins[b].zIndex);
      placement = cascadeLayout(byDepth, area, withTerminal);
    } else {
      placement = gridLayout(popups, area, withTerminal, current);
    }
  }

  visible.forEach((id) => {
    if (!placement[id]) placement[id] = clampIntoView(rectOf(id), opts.vw, opts.vh);
  });

  let changed = false;
  const next = { ...wins };
  all.forEach((id) => {
    const w = wins[id];
    const r = placement[id];
    const role = stage && r && id !== 'terminal' ? (id === stage ? 'stage' : 'rail') : undefined;
    const moved = !!r && (r.x !== w.x || r.y !== w.y || r.width !== w.width || r.height !== w.height);
    if (!moved && role === w.role) return;
    changed = true;
    next[id] = {
      ...w,
      ...(moved ? r : null),
      role,
      layoutTick: moved ? (w.layoutTick ?? 0) + 1 : w.layoutTick,
    };
  });
  return changed ? next : wins;
}
