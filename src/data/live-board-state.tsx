import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { syncLiveBoards } from './live-board-runtime';
import type { LiveBoard } from './live-board';
import { readLiveBoards, removeLiveBoard, writeLiveBoard } from './personal-store';
import { useTransit } from './state';

function useBoardsState() {
  const { network, now, live } = useTransit();
  const [boards, setBoards] = useState<LiveBoard[]>();
  const [loadError, setLoadError] = useState(false);
  const [syncError, setSyncError] = useState(false);
  const [resume, setResume] = useState(0);
  const enabled = !!boards?.some((board) => board.enabled);
  const tick = enabled ? Math.floor(now / 30) : 0;
  const feed = tick ? live.trip : undefined;

  const reload = useCallback(async () => {
    try { setBoards(await readLiveBoards()); setLoadError(false); }
    catch { setLoadError(true); }
  }, []);

  useEffect(() => {
    void reload();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') setResume((value) => value + 1);
    });
    return () => subscription.remove();
  }, [reload]);

  useEffect(() => {
    if (!boards || (enabled && !network) || (AppState.currentState !== 'active' && AppState.currentState !== null)) return;
    let active = true;
    void syncLiveBoards({ network, foreground: true, feed, refreshTask: true }).then(
      () => { if (active) setSyncError(false); },
      () => { if (active) setSyncError(true); },
    );
    return () => { active = false; };
  }, [boards, enabled, network, feed, tick, resume]);

  async function save(board: LiveBoard) {
    await writeLiveBoard({ ...board, updatedAt: Date.now() });
    await reload();
  }

  async function remove(id: string) {
    await removeLiveBoard(id);
    await reload();
  }

  return { boards, loadError, syncError, reload, save, remove };
}

const BoardContext = createContext<ReturnType<typeof useBoardsState> | null>(null);

export function LiveBoardsProvider({ children }: { children: ReactNode }) {
  const state = useBoardsState();
  return <BoardContext.Provider value={state}>{children}</BoardContext.Provider>;
}

export function useLiveBoards() {
  const state = useContext(BoardContext);
  if (!state) throw new Error('Tableaux Live indisponibles');
  return state;
}
