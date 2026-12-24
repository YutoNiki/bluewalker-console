import { createInitialWindows } from '../data/windowDefaults';
import { LayoutMode, WindowId, WindowState } from '../types/console';
import { arrangeWindows, isVisible, overlapArea, Rect, WindowMap } from './layoutEngine';

// Pure desktop transitions: (desk, action) -> desk. Because nothing here has side effects, callers can
// also run a transition just to look at the outcome (e.g. "where will this popup land?").

export interface Viewport {
  vw: number;
  vh: number;
}

export interface Desk {
  windows: WindowMap;
  mode: LayoutMode;
  /** FOCUS mode: popup that owns the main stage (null = most recently opened one) */
  stageId: WindowId | null;
  focusedId: WindowId | null;
  /** What to return to when a temporary FOCUS (title bar double-click) ends */
  stash: { mode: LayoutMode; placed: Partial<Record<WindowId, Rect & { pinned: boolean }>> } | null;
  z: number;
  opened: number;
}

const BASE_Z = 60;

const patch = (wins: WindowMap, id: WindowId, change: Partial<WindowState>): WindowMap => ({
  ...wins,
  [id]: { ...wins[id], ...change },
});

const visibleIds = (wins: WindowMap) =>
  (Object.keys(wins) as WindowId[]).filter((id) => isVisible(wins[id]));

function raise(desk: Desk, id: WindowId): Desk {
  const z = desk.z + 1;
  return { ...desk, z, windows: patch(desk.windows, id, { zIndex: z }) };
}

const isCovered = (wins: WindowMap, id: WindowId, by: (other: WindowState) => boolean) =>
  visibleIds(wins).some(
    (o) =>
      o !== id &&
      wins[o].zIndex > wins[id].zIndex &&
      by(wins[o]) &&
      overlapArea(wins[o], wins[id]) > 0
  );

/** Hand-placed windows float above the tiles, and nothing is ever left covering the shell */
function restack(desk: Desk): Desk {
  let next = desk;
  if (desk.mode !== 'free') {
    visibleIds(desk.windows)
      .filter((id) => id !== 'terminal' && desk.windows[id].userPlaced)
      .sort((a, b) => desk.windows[a].zIndex - desk.windows[b].zIndex)
      .forEach((id) => {
        if (isCovered(next.windows, id, (o) => !o.userPlaced)) next = raise(next, id);
      });
  }
  if (isVisible(next.windows.terminal) && isCovered(next.windows, 'terminal', () => true)) {
    next = raise(next, 'terminal');
  }
  return next;
}

function settle(desk: Desk, vp: Viewport, justOpened: WindowId[] = []): Desk {
  const windows = arrangeWindows(desk.windows, desk.mode, {
    ...vp,
    stageId: desk.stageId,
    justOpened,
  });
  return restack(windows === desk.windows ? desk : { ...desk, windows });
}

const withoutPins = (wins: WindowMap): WindowMap =>
  (Object.keys(wins) as WindowId[]).reduce(
    (acc, id) => (acc[id].userPlaced ? patch(acc, id, { userPlaced: false }) : acc),
    wins
  );

/** Marks a window visible on top. Keeps its open order unless it was hidden. */
function show(desk: Desk, id: WindowId): Desk {
  const wasVisible = isVisible(desk.windows[id]);
  const z = desk.z + 1;
  const opened = wasVisible ? desk.opened : desk.opened + 1;
  return {
    ...desk,
    z,
    opened,
    windows: patch(desk.windows, id, {
      isOpen: true,
      isMinimized: false,
      zIndex: z,
      openedAt: wasVisible ? desk.windows[id].openedAt : opened,
    }),
  };
}

export function createDesk(openIds: WindowId[], mode: LayoutMode, vp: Viewport): Desk {
  let desk: Desk = {
    windows: createInitialWindows(vp.vw, vp.vh, openIds),
    mode,
    stageId: null,
    focusedId: 'terminal',
    stash: null,
    z: BASE_Z,
    opened: 0,
  };
  openIds
    .filter((id) => id !== 'terminal')
    .forEach((id) => {
      desk = show({ ...desk, windows: patch(desk.windows, id, { isOpen: false }) }, id);
    });
  return raise(settle(show(desk, 'terminal'), vp), 'terminal');
}

/** Click-to-front. Never re-arranges: windows must not move away from under the pointer. */
export function focusWindow(desk: Desk, id: WindowId): Desk {
  const top = visibleIds(desk.windows).every(
    (o) => o === id || desk.windows[o].zIndex < desk.windows[id].zIndex
  );
  if (top) return desk.focusedId === id ? desk : { ...desk, focusedId: id };
  return { ...raise(desk, id), focusedId: id };
}

/** Dock click: show, raise and (in FOCUS) promote */
export function summonWindow(desk: Desk, id: WindowId, vp: Viewport): Desk {
  const wasClosed = !desk.windows[id].isOpen;
  const shown = show(desk, id);
  const next: Desk = {
    ...shown,
    focusedId: id,
    stageId: id === 'terminal' ? desk.stageId : id,
  };
  const settled = settle(next, vp, wasClosed ? [id] : []);
  // The operator asked for this window: it wins over whatever restacking did
  return focusWindow(settled, id);
}

/** Command result: open its popups, pulse the linked ones, keep the shell readable */
export function openPopups(
  desk: Desk,
  openIds: WindowId[],
  pulseIds: WindowId[],
  vp: Viewport
): Desk {
  const fresh = openIds.filter((id) => !isVisible(desk.windows[id]));
  let next = desk;
  openIds.forEach((id) => {
    next = show(next, id);
  });
  if (!isVisible(next.windows.terminal)) next = show(next, 'terminal');
  let windows = next.windows;
  new Set([...openIds, ...pulseIds]).forEach((id) => {
    if (windows[id].isOpen) {
      windows = patch(windows, id, { pulseTick: (windows[id].pulseTick ?? 0) + 1 });
    }
  });
  const popups = openIds.filter((id) => id !== 'terminal');
  const stageId = popups.find((id) => fresh.includes(id)) ?? popups[0] ?? desk.stageId;
  return settle({ ...next, windows, stageId }, vp, fresh);
}

function hide(desk: Desk, id: WindowId, change: Partial<WindowState>, vp: Viewport): Desk {
  return settle(
    {
      ...desk,
      windows: patch(desk.windows, id, change),
      focusedId: desk.focusedId === id ? 'terminal' : desk.focusedId,
      stageId: desk.stageId === id ? null : desk.stageId,
    },
    vp
  );
}

export const closeWindow = (desk: Desk, id: WindowId, vp: Viewport): Desk =>
  hide(desk, id, { isOpen: false, isMinimized: false, userPlaced: false }, vp);

export const minimizeWindow = (desk: Desk, id: WindowId, vp: Viewport): Desk =>
  hide(desk, id, { isMinimized: true }, vp);

export const placeWindow = (desk: Desk, id: WindowId, rect: Partial<Rect>): Desk => ({
  ...desk,
  windows: patch(desk.windows, id, { ...rect, userPlaced: true }),
});

export const unpinWindow = (desk: Desk, id: WindowId, vp: Viewport): Desk =>
  settle({ ...desk, windows: patch(desk.windows, id, { userPlaced: false }) }, vp);

/** Explicit layout choice: every window joins in, hand-placed ones included */
export function setLayoutMode(desk: Desk, mode: LayoutMode, vp: Viewport): Desk {
  const focused = desk.focusedId;
  const stageId =
    focused && focused !== 'terminal' && isVisible(desk.windows[focused]) ? focused : desk.stageId;
  return settle(
    {
      ...desk,
      mode,
      stageId: mode === 'focus' ? stageId : desk.stageId,
      stash: null,
      windows: mode === 'free' ? desk.windows : withoutPins(desk.windows),
    },
    vp
  );
}

/** Title bar double-click: put a popup on the main stage, again to go back exactly where we were */
export function toggleStage(desk: Desk, id: WindowId, vp: Viewport): Desk {
  if (id === 'terminal') return desk;
  if (desk.mode !== 'focus') {
    const placed: NonNullable<Desk['stash']>['placed'] = {};
    visibleIds(desk.windows).forEach((w) => {
      const { x, y, width, height, userPlaced = false } = desk.windows[w];
      placed[w] = { x, y, width, height, pinned: userPlaced };
    });
    return settle(
      {
        ...desk,
        mode: 'focus',
        stageId: id,
        stash: { mode: desk.mode, placed },
        windows: withoutPins(desk.windows),
      },
      vp
    );
  }
  if (desk.windows[id].role !== 'stage') {
    return settle(
      { ...desk, stageId: id, windows: patch(desk.windows, id, { userPlaced: false }) },
      vp
    );
  }
  // Old positions double as hints: with the same windows open, the engine lands on the same layout
  const mode = desk.stash?.mode ?? 'grid';
  let windows = desk.windows;
  visibleIds(windows).forEach((w) => {
    const old = desk.stash?.placed[w];
    if (!old) return;
    const { pinned, ...rect } = old;
    windows = patch(windows, w, {
      ...rect,
      userPlaced: pinned,
      layoutTick: (windows[w].layoutTick ?? 0) + 1,
    });
  });
  return settle({ ...desk, mode, stash: null, windows }, vp);
}

/** Called on every keystroke: the shell comes back if hidden and surfaces if anything covers it */
export function revealTerminal(desk: Desk, vp: Viewport): Desk {
  return isVisible(desk.windows.terminal)
    ? restack(desk)
    : settle(show(desk, 'terminal'), vp, []);
}

export const relayout = (desk: Desk, vp: Viewport): Desk => settle(desk, vp);
