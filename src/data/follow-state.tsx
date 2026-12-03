import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Journey } from './journey';
import type { LocalNetwork } from './storage';

type Session = { journey: Journey; timetable?: LocalNetwork; index: number; walkInstruction: number; rideOverride?: number; platformReady: boolean };
type FollowState = {
  session: Session | null;
  start: (journey: Journey, timetable?: LocalNetwork) => void;
  goTo: (index: number) => void;
  setWalkInstruction: (value: number | ((index: number) => number)) => void;
  setRideOverride: (index?: number) => void;
  confirmPlatform: (ready: boolean) => void;
  clear: () => void;
};
const Follow = createContext<FollowState | null>(null);

export function FollowProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  return <Follow.Provider value={{
    session,
    start: (journey, timetable) => setSession({ journey, timetable, index: 0, walkInstruction: 0, platformReady: false }),
    goTo: (index) => setSession((current) => current && { ...current, index: Math.max(0, index), walkInstruction: 0, platformReady: false, rideOverride: undefined }),
    setWalkInstruction: (value) => setSession((current) => {
      if (!current) return current;
      const next = typeof value === 'number' ? value : value(current.walkInstruction);
      return next === current.walkInstruction ? current : { ...current, walkInstruction: next };
    }),
    setRideOverride: (index) => setSession((current) => current && { ...current, rideOverride: index }),
    confirmPlatform: (ready) => setSession((current) => current && current.platformReady !== ready ? { ...current, platformReady: ready } : current),
    clear: () => setSession(null),
  }}>{children}</Follow.Provider>;
}

export function useFollow() {
  const value = useContext(Follow);
  if (!value) throw new Error('Suivi d’itinéraire indisponible');
  return value;
}
