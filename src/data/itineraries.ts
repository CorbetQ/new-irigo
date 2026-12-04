import { departureDestination } from './destination';
import { normalize } from './gtfs';
import { timetableLine } from './line-five';
import { timetableReader, type Reader, type Stop } from './network';

type Pattern = {
  trip: string;
  shape: string | null;
  headsign: string;
  direction: number | null;
  stops: Stop[];
  tripIds: string[];
};

export type LineItinerary = {
  id: string;
  label: string;
  stops: Stop[];
  patterns: Pattern[];
  tripIds: Set<string>;
};

const station = (stop: Stop) => normalize(stop.name);
const words = (name: string) => normalize(name).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const advertises = (label: string, stop: Stop) => label === words(stop.name) || label.endsWith(` ${words(stop.name)}`);

function isShortWorking(pattern: Pattern, full: Pattern, branches: string[][]) {
  if (pattern.direction !== full.direction || pattern.stops.length >= full.stops.length) return false;
  for (const index of [0, -1]) {
    const a = pattern.stops.at(index)!;
    const b = full.stops.at(index)!;
    if (station(a) !== station(b) && branches.some((endpoints) =>
      endpoints.some((name) => advertises(name, a)) && endpoints.some((name) => advertises(name, b)))) return false;
  }
  let next = 0;
  for (const stop of full.stops) {
    if (station(stop) === station(pattern.stops[next]) && ++next === pattern.stops.length) return true;
  }
  return false;
}

function servedStops(patterns: Pattern[]) {
  const stops: Stop[] = [];
  const known = new Set<string>();
  for (const pattern of patterns) {
    // Insert stops from a detour before the next shared stop of the itinerary.
    let before = stops.length;
    for (let i = pattern.stops.length - 1; i >= 0; i--) {
      const stop = pattern.stops[i];
      if (known.has(stop.id)) before = stops.findIndex(({ id }) => id === stop.id);
      else {
        known.add(stop.id);
        stops.splice(before, 0, stop);
      }
    }
  }
  return stops;
}

export async function lineItineraries(db: Reader, route: string): Promise<LineItinerary[]> {
  db = timetableReader(db, route);
  const service = timetableLine(route);
  const bindings = [service.route, service.direction, service.direction];
  const [trips, stops, line] = await Promise.all([
    db.all<Omit<Pattern, 'stops' | 'tripIds'> & { stops: string }>(`
      SELECT t.id AS trip, t.headsign, t.direction, t.shape,
        (SELECT group_concat(stop, char(31)) FROM (SELECT stop FROM times WHERE trip = t.id ORDER BY seq)) AS stops
      FROM trips t WHERE t.route = ? AND (? IS NULL OR t.direction = ?) ORDER BY t.id
    `, bindings),
    db.all<Stop>(`
      SELECT DISTINCT s.id, s.code, s.name, s.lat, s.lon, s.wheelchair
      FROM trips t JOIN times x ON x.trip = t.id JOIN stops s ON s.id = x.stop
      WHERE t.route = ? AND (? IS NULL OR t.direction = ?)
    `, bindings),
    db.first<{ label: string }>('SELECT label FROM routes WHERE id = ?', [service.route]),
  ]);
  const branches = (line?.label ?? '').split(/\s+-\s+/).filter((end) => end.includes('/')).map((end) => end.split('/').map(words));
  const byStop = new Map(stops.map((stop) => [stop.id, stop]));
  const byPattern = new Map<string, Pattern>();
  for (const trip of trips) {
    if (!trip.stops) continue;
    const key = JSON.stringify([trip.direction, trip.shape, trip.headsign, trip.stops]);
    const known = byPattern.get(key);
    if (known) known.tripIds.push(trip.trip);
    else {
      const ordered = trip.stops.split('\u001f').flatMap((id) => byStop.get(id) ?? []);
      if (ordered.length >= 2) byPattern.set(key, { ...trip, stops: ordered, tripIds: [trip.trip] });
    }
  }
  const pairs = new Map<string, Pattern[]>();
  for (const pattern of byPattern.values()) {
    const key = JSON.stringify([pattern.direction, station(pattern.stops[0]), station(pattern.stops.at(-1)!)]);
    const pair = pairs.get(key);
    if (pair) pair.push(pattern);
    else pairs.set(key, [pattern]);
  }
  const length = (patterns: Pattern[]) => Math.max(...patterns.map((item) => item.stops.length));
  const groups: { id: string; patterns: Pattern[]; full: Pattern[] }[] = [];
  for (const [id, patterns] of [...pairs].sort((a, b) => length(b[1]) - length(a[1]))) {
    const parent = groups.find(({ full }) => patterns.every((item) => full.some((route) => isShortWorking(item, route, branches))));
    if (parent) parent.patterns.push(...patterns);
    else groups.push({ id, patterns: [...patterns], full: patterns });
  }
  const choices = groups.map(({ id, patterns, full }) => {
    const primary = [...full].sort((a, b) => b.tripIds.length - a.tripIds.length)[0];
    const ordered = [primary, ...patterns.filter((item) => item !== primary)];
    const origin = primary.stops[0].name;
    const name = departureDestination(primary.headsign ?? '').name || primary.stops.at(-1)!.name;
    return {
      id, name, origin, direction: primary.direction, stops: servedStops(ordered),
      patterns: ordered, tripIds: new Set(patterns.flatMap((item) => item.tripIds)),
    };
  });
  return choices.sort((a, b) => (a.direction ?? 0) - (b.direction ?? 0) || b.tripIds.size - a.tripIds.size)
    .map(({ name, origin, ...choice }) => ({
      ...choice,
      label: choices.some((other) => other.id !== choice.id && normalize(other.name) === normalize(name))
        ? `${name} · depuis ${origin}` : name,
    }));
}
