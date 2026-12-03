import { createContext, useContext, useState, type ReactNode } from 'react';
import type { Journey } from './journey';

type Session = { journey: Journey; index: number; walkInstruction: number; rideOverride?: number };
type FollowState = {
  session: Session | null;
  start: (journey: Journey) => void;
  goTo: (index: number) => void;
  setWalkInstruction: (value: number | ((index: number) => number)) => void;
  setRideOverride: (index?: number) => void;
  clear: () => void;
};
const Follow = createContext<FollowState | null>(null);

export function FollowProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  return <Follow.Provider value={{
    session,
    start: (journey) => setSession({ journey, index: 0, walkInstruction: 0 }),
    goTo: (index) => setSession((current) => current && { journey: current.journey, index: Math.max(0, index), walkInstruction: 0 }),
    setWalkInstruction: (value) => setSession((current) => current && {
      ...current, walkInstruction: typeof value === 'number' ? value : value(current.walkInstruction),
    }),
    setRideOverride: (index) => setSession((current) => current && { ...current, rideOverride: index }),
    clear: () => setSession(null),
  }}>{children}</Follow.Provider>;
}

export function useFollow() {
  const value = useContext(Follow);
  if (!value) throw new Error('Suivi d’itinéraire indisponible');
  return value;
}
