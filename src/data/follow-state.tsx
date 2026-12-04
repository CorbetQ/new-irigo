import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { moveFollow, recordRideObservation } from './follow-progress';
import { journeyLiveExpiry } from './journey-live-card';
import type { Journey, Place } from './journey';
import { enableBackgroundLocation, publishLive, stopBackgroundLocation, stopLiveIfOff } from './live-monitor';
import { stagesFor, type RideObservation } from './navigation';
import { allowNotifications } from './notifications';
import { activeFollow, changeFollow, createPersonalId } from './personal-store';
import type { FollowSession } from './personal';
import { useTransit } from './state';
import { transitForFollow, type LocalNetwork } from './storage';
import { nowSeconds } from './time';

type Session = FollowSession & { timetable?: LocalNetwork };
function keepSession(previous: FollowSession | null, next: FollowSession | null) {
  return previous?.id === next?.id && previous?.revision === next?.revision ? previous : next;
}

type LiveResult = 'enabled' | 'permission' | 'unavailable';
type FollowState = {
  session: Session | null;
  start: (journey: Journey, timetable?: LocalNetwork, origin?: Place, destination?: Place) => Promise<void>;
  goTo: (index: number) => void;
  setWalkInstruction: (value: number) => void;
  setRideOverride: (index?: number) => void;
  setRideObservation: (observation: RideObservation) => void;
  confirmPlatform: (ready: boolean) => void;
  enableLive: () => Promise<LiveResult>;
  setBackground: (enabled: boolean) => Promise<LiveResult>;
  disableLive: () => Promise<void>;
  clear: () => Promise<void>;
};
const Follow = createContext<FollowState | null>(null);

export function FollowProvider({ children }: { children: ReactNode }) {
  const d = useTransit();
  const [persisted, setPersisted] = useState<FollowSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [pinned, setPinned] = useState<LocalNetwork>();
  const pending = useRef(Promise.resolve());

  const queue = useCallback(<T,>(work: () => Promise<T>) => {
    const next = pending.current.then(work);
    pending.current = next.then(() => {}, () => {});
    return next;
  }, []);

  useEffect(() => {
    let mounted = true;
    function refresh() {
      void queue(async () => {
        const current = await activeFollow();
        if (mounted) { setPersisted((previous) => keepSession(previous, current)); setLoaded(true); }
      }).catch(() => {});
    }
    refresh();
    const listener = AppState.addEventListener('change', (state) => { if (state === 'active') refresh(); });
    return () => { mounted = false; listener.remove(); };
  }, [queue]);

  const tableName = persisted?.timetableName;
  useEffect(() => {
    if (!tableName || pinned?.name === tableName || d.network?.name === tableName) return;
    let active = true;
    void transitForFollow(tableName).then((value) => { if (active && value.name === tableName) setPinned(value); }).catch(() => {});
    return () => { active = false; };
  }, [tableName, pinned?.name, d.network?.name]);

  const timetable = tableName && pinned?.name === tableName ? pinned : d.network;
  const session: Session | null = persisted ? { ...persisted, timetable } : null;

  const edit = useCallback((mutate: (current: FollowSession | null) => FollowSession | null) => queue(async () => {
    const next = await changeFollow(mutate);
    setPersisted((previous) => keepSession(previous, next));
    setLoaded(true);
    return next;
  }), [queue]);

  useEffect(() => {
    if (!loaded) return;
    if (!persisted || persisted.liveMode === 'off') {
      void stopLiveIfOff().catch(() => {});
    } else if (d.now >= journeyLiveExpiry(persisted)) {
      void edit((current) => current?.id === persisted.id ? { ...current, liveMode: 'off' } : current).catch(() => {});
    } else if (AppState.currentState === 'active') {
      void publishLive(persisted, timetable?.reader, d.live).catch(() => {});
    }
  }, [loaded, persisted, timetable, d.live, d.now, edit]);

  function withStep(update: (current: FollowSession) => FollowSession) {
    void edit((current) => current && current.id === persisted?.id && current.index === persisted.index ? update(current) : current).catch(() => {});
  }

  async function enableLive(): Promise<LiveResult> {
    const current = await activeFollow();
    if (!current || current.id !== persisted?.id || current.index >= stagesFor(current.journey).length) return 'unavailable';
    if (Platform.OS === 'web') return 'unavailable';
    if (Platform.OS === 'android' && !await allowNotifications('journey')) return 'permission';
    const next = await edit((active) => active?.id === current.id && active.liveMode === 'off'
      && active.index < stagesFor(active.journey).length ? { ...active, liveMode: 'screen' } : active);
    if (next?.id !== current.id || next.liveMode === 'off') return 'unavailable';
    if (await publishLive(next, timetable?.reader, d.live, true).catch(() => false)) return 'enabled';
    if (current.liveMode === 'off') await edit((active) => active?.id === next.id && active.liveMode === 'screen'
      ? { ...active, liveMode: 'off' } : active);
    await stopLiveIfOff();
    return 'unavailable';
  }

  async function setBackground(enabled: boolean): Promise<LiveResult> {
    if (!persisted || persisted.liveMode === 'off') return 'unavailable';
    if (!enabled) {
      await edit((current) => current?.id === persisted.id && current.liveMode === 'background' ? { ...current, liveMode: 'screen' } : current);
      await stopBackgroundLocation();
      return 'enabled';
    }
    const result = await enableBackgroundLocation();
    if (result !== 'enabled') return result;
    const next = await edit((current) => current?.id === persisted.id && current.liveMode !== 'off' ? { ...current, liveMode: 'background' } : current);
    if (next?.id === persisted.id && next.liveMode === 'background') return 'enabled';
    await stopBackgroundLocation();
    return 'unavailable';
  }

  return <Follow.Provider value={{
    session,
    start: async (journey, network, origin, destination) => {
      const id = await createPersonalId();
      const selected = network ?? d.network;
      const ids = [...new Set(journey.legs.flatMap((leg) => leg.kind === 'ride' ? [leg.route] : []))];
      const routeNames = ids.map((route) => ({ id: route, name: d.lineById.get(route)?.name ?? route, mode: d.lineById.get(route)?.mode }));
      await edit(() => ({ id, revision: 0, startedAt: nowSeconds(), journey, routeNames, origin, destination,
        timetableName: selected?.name, index: 0, walkInstruction: 0, platformReady: false, liveMode: 'off' }));
      setPinned(selected);
      await stopLiveIfOff().catch(() => {});
    },
    goTo: (index) => withStep((current) => moveFollow(current, index)),
    setWalkInstruction: (value) => withStep((current) => value === current.walkInstruction ? current : { ...current, walkInstruction: value }),
    setRideOverride: (index) => withStep((current) => index === current.rideOverride ? current : { ...current, rideOverride: index }),
    setRideObservation: (observation) => withStep((current) => recordRideObservation(current, observation)),
    confirmPlatform: (ready) => withStep((current) => ready === current.platformReady ? current : { ...current, platformReady: ready }),
    enableLive, setBackground,
    disableLive: async () => {
      await edit((current) => current && current.id === persisted?.id ? { ...current, liveMode: 'off' } : current);
      await stopLiveIfOff();
    },
    clear: async () => {
      await edit((current) => current?.id === persisted?.id ? null : current);
      await stopLiveIfOff();
    },
  }}>{children}</Follow.Provider>;
}

export function useFollow() {
  const value = useContext(Follow);
  if (!value) throw new Error('Suivi d’itinéraire indisponible');
  return value;
}
