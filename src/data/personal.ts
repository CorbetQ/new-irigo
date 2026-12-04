import type { Journey, Place } from './journey';
import { lineFive, lineFiveHeadsign } from './line-five';
import type { RideObservation } from './navigation';
import type { Point } from './network';
import { parisDate, parisHour } from './time';

export type SavedPlace = Place & { id: string; label: string; createdAt: number };
export type TripEndpoint = { name: string; place?: Place };
export type TripRoute = { id: string; name: string; mode?: number };
export type CompletedTrip = {
  id: string;
  startedAt: number;
  finishedAt: number;
  from: TripEndpoint;
  to: TripEndpoint;
  walks: number;
  walkMeters: number;
  rides: { route: TripRoute; from: string; to: string }[];
  wheelchair: boolean;
};

export type FollowSession = {
  id: string;
  revision: number;
  startedAt: number;
  journey: Journey;
  routeNames: TripRoute[];
  origin?: Place;
  destination?: Place;
  timetableName?: string;
  index: number;
  walkInstruction: number;
  rideOverride?: number;
  rideObservation?: RideObservation;
  platformReady: boolean;
  liveMode: 'off' | 'screen' | 'background';
};

export function splitSavedFollowLines(session: FollowSession): FollowSession {
  const directions = new Map<string, TripRoute>();
  const legs = session.journey.legs.map((leg) => {
    if (leg.kind !== 'ride' || leg.route !== lineFive) return leg;
    const direction = lineFiveHeadsign(leg.headsign);
    if (!direction) return leg;
    directions.set(direction.id, { id: direction.id, name: direction.name, mode: 3 });
    return { ...leg, route: direction.id };
  });
  return directions.size ? {
    ...session, journey: { ...session.journey, legs },
    routeNames: [...session.routeNames.filter(({ id }) => !directions.has(id)), ...directions.values()],
  } : session;
}

export function isPoint(value: unknown): value is Point {
  if (!value || typeof value !== 'object') return false;
  const { lat, lon } = value as Point;
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
}

function endpoint(point: Place | undefined, fallback: string): TripEndpoint {
  if (!point) return { name: fallback };
  const { lat, lon, name, stop } = point;
  return { name, place: name === 'Ma position' ? undefined : { lat, lon, name, stop } };
}

export function completeTrip(session: FollowSession, finishedAt: number): CompletedTrip {
  const { legs } = session.journey;
  const walks = legs.filter((leg) => leg.kind === 'walk');
  const routeNames = new Map(session.routeNames.map((route) => [route.id, route]));
  return {
    id: session.id,
    startedAt: session.startedAt,
    finishedAt: Math.max(finishedAt, session.startedAt),
    from: endpoint(session.origin, legs[0]?.from ?? 'Départ'),
    to: endpoint(session.destination, legs.at(-1)?.to ?? 'Arrivée'),
    walks: walks.length,
    walkMeters: walks.reduce((sum, walk) => sum + walk.meters, 0),
    rides: legs.flatMap((leg) => leg.kind === 'ride' ? [{
      route: routeNames.get(leg.route) ?? { id: leg.route, name: leg.route }, from: leg.from, to: leg.to,
    }] : []),
    wheelchair: !!session.journey.wheelchair,
  };
}

function ranking(names: string[]) {
  const totals = new Map<string, number>();
  for (const name of names) totals.set(name, (totals.get(name) ?? 0) + 1);
  return [...totals].map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'fr', { numeric: true }));
}

const weekdays = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

export function annualStats(history: CompletedTrip[], year: number) {
  const trips = history.filter((trip) => parisDate(trip.finishedAt).year === year);
  const days = new Map(trips.map((trip) => {
    const date = parisDate(trip.finishedAt);
    return [date.toString(), date] as const;
  }));
  let streak = 0;
  let run = 0;
  let previous: ReturnType<typeof parisDate> | undefined;
  for (const date of [...days.keys()].sort()) {
    const day = days.get(date)!;
    run = previous?.add({ days: 1 }).equals(day) ? run + 1 : 1;
    streak = Math.max(streak, run);
    previous = day;
  }
  const rides = trips.flatMap((trip) => trip.rides);
  const seconds = trips.map((trip) => Math.max(0, trip.finishedAt - trip.startedAt));
  return {
    trips: trips.length,
    minutes: Math.round(seconds.reduce((minutes, seconds) => minutes + seconds, 0) / 60),
    longest: Math.round(seconds.reduce((longest, seconds) => Math.max(longest, seconds), 0) / 60),
    walkMeters: trips.reduce((sum, trip) => sum + trip.walkMeters, 0),
    boardings: rides.length,
    connected: trips.reduce((sum, trip) => sum + Math.max(0, trip.rides.length - 1), 0),
    tram: rides.filter(({ route }) => route.mode === 0).length,
    bus: rides.filter(({ route }) => route.mode === 3).length,
    walkedOnly: trips.filter((trip) => !trip.rides.length).length,
    lines: ranking(rides.map(({ route }) => route.name)),
    stops: ranking(rides.flatMap(({ from, to }) => [from, to])),
    day: ranking(trips.map((trip) => weekdays[parisDate(trip.startedAt).dayOfWeek - 1]))[0],
    activeDays: days.size,
    streak,
    early: trips.filter((trip) => parisHour(trip.startedAt) < 7).length,
    late: trips.filter((trip) => parisHour(trip.startedAt) >= 22).length,
  };
}
