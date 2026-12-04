import type { Journey, Place } from './journey';
import type { Route } from './network';

export const tripService = 'https://maine-en-route-trajets.qcorbet.chatgpt.site';

export type SharedTrip = {
  v: 1; from: Place; to: Place; start: number; end: number;
  legs: { from: string; to: string; mode: string; start: number; end: number }[];
};

const name = (value: unknown) => typeof value === 'string' && value.trim().length > 0 && value.length <= 240;
const epoch = (value: unknown) => typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 4102444800;
function point(value: unknown): value is Place {
  if (!value || typeof value !== 'object') return false;
  const { lat, lon, name: label, stop } = value as Place;
  return name(label) && Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 &&
    (stop === undefined || name(stop));
}

export function parseSharedTrip(raw: string | undefined): SharedTrip | undefined {
  if (!raw || raw.length > 12_000) return;
  try {
    const trip = JSON.parse(raw) as SharedTrip;
    if (trip?.v !== 1 || !point(trip.from) || !point(trip.to) || !epoch(trip.start) || !epoch(trip.end) ||
      trip.start > trip.end || !Array.isArray(trip.legs) || trip.legs.length < 1 || trip.legs.length > 12 ||
      !trip.legs.every((leg) => leg && name(leg.from) && name(leg.to) && name(leg.mode) &&
        epoch(leg.start) && epoch(leg.end) && leg.start <= leg.end && leg.start >= trip.start && leg.end <= trip.end)) return;
    return trip;
  } catch { return; }
}

const plainPlace = ({ name, stop, lat, lon }: Place) => ({ name: name.slice(0, 240), stop, lat, lon });

export function sharedTripURL(journey: Journey, from: Place, to: Place, lines: ReadonlyMap<string, Route>) {
  const serialized = JSON.stringify({
    v: 1, from: plainPlace(from), to: plainPlace(to), start: journey.departure, end: journey.arrival,
    legs: journey.legs.map((leg) => {
      const mode = leg.kind === 'walk' ? 'À pied' : lines.get(leg.route)?.name ??
        (leg.route.startsWith('ter:') ? 'TER' : leg.route);
      return { from: leg.from, to: leg.to, start: leg.departure, end: leg.arrival, mode };
    }),
  } satisfies SharedTrip);
  const encoded = encodeURIComponent(serialized);
  if (!parseSharedTrip(serialized) || encoded.length > 12_000) throw new Error('Ce trajet ne peut pas être partagé');
  return `${tripService}/trajet#${encoded}`;
}
