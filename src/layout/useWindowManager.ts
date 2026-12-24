import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutMode, WindowId } from '../types/console';
import * as D from './desk';
import type { WindowMap } from './layoutEngine';

const STORAGE_KEY = 'bw.layoutMode';

export const LAYOUT_MODES: LayoutMode[] = ['grid', 'focus', 'cascade', 'free'];

function readStoredMode(): LayoutMode {
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY) as LayoutMode | null;
    return stored && LAYOUT_MODES.includes(stored) ? stored : 'grid';
  } catch {
    return 'grid';
  }
}

function storeMode(mode: LayoutMode) {
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Private browsing: the choice simply lasts for this session
  }
}

const viewport = (): D.Viewport => ({ vw: window.innerWidth, vh: window.innerHeight });

export interface WindowActions {
  reset: (openIds: WindowId[]) => void;
  focus: (id: WindowId) => void;
  summon: (id: WindowId) => void;
  openPopups: (openIds: WindowId[], pulseIds: WindowId[]) => void;
  /** Where every window would be after `openPopups(openIds)`, without touching anything */
  planPopups: (openIds: WindowId[]) => WindowMap;
  close: (id: WindowId) => void;
  minimize: (id: WindowId) => void;
  move: (id: WindowId, x: number, y: number) => void;
  resize: (id: WindowId, x: number, y: number, width: number, height: number) => void;
  unpin: (id: WindowId) => void;
  toggleStage: (id: WindowId) => void;
  setMode: (mode: LayoutMode) => void;
  revealTerminal: () => void;
  /** Latest window map, readable from timers and event handlers without stale closures */
  peek: () => WindowMap;
}

export function useWindowManager(initialOpen: WindowId[]): { desk: D.Desk; actions: WindowActions } {
  const [desk, setDesk] = useState<D.Desk>(() =>
    D.createDesk(initialOpen, readStoredMode(), viewport())
  );
  const deskRef = useRef(desk);

  const actions = useMemo<WindowActions>(() => {
    // Transitions run here, not inside a setState updater: StrictMode double-invokes updaters
    const commit = (fn: (d: D.Desk) => D.Desk) => {
      const next = fn(deskRef.current);
      if (next === deskRef.current) return;
      deskRef.current = next;
      setDesk(next);
    };
    return {
      reset: (openIds) => commit((d) => D.createDesk(openIds, d.stash?.mode ?? d.mode, viewport())),
      focus: (id) => commit((d) => D.focusWindow(d, id)),
      summon: (id) => commit((d) => D.summonWindow(d, id, viewport())),
      openPopups: (openIds, pulseIds) =>
        commit((d) => D.openPopups(d, openIds, pulseIds, viewport())),
      planPopups: (openIds) => D.openPopups(deskRef.current, openIds, [], viewport()).windows,
      close: (id) => commit((d) => D.closeWindow(d, id, viewport())),
      minimize: (id) => commit((d) => D.minimizeWindow(d, id, viewport())),
      move: (id, x, y) => commit((d) => D.placeWindow(d, id, { x, y })),
      resize: (id, x, y, width, height) =>
        commit((d) => D.placeWindow(d, id, { x, y, width, height })),
      unpin: (id) => commit((d) => D.unpinWindow(d, id, viewport())),
      toggleStage: (id) => commit((d) => D.toggleStage(d, id, viewport())),
      setMode: (mode) => {
        storeMode(mode);
        commit((d) => D.setLayoutMode(d, mode, viewport()));
      },
      revealTerminal: () => commit((d) => D.revealTerminal(d, viewport())),
      peek: () => deskRef.current.windows,
    };
  }, []);

  useEffect(() => {
    let timer = 0;
    const onResize = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const next = D.relayout(deskRef.current, viewport());
        if (next !== deskRef.current) {
          deskRef.current = next;
          setDesk(next);
        }
      }, 90);
    };
    window.addEventListener('resize', onResize);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return { desk, actions };
}
