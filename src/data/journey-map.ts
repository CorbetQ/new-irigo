import { getStop, meters, shapePoints, timetableReader, variantStops, type Point, type Reader } from './network';
import { walkingTrace, type Journey, type Place } from './journey';

export type JourneyMapLeg = { path: Point[]; route?: string; approximate?: boolean };

export function ridePath(stops: Point[], shape: Point[], from: number, to: number): Pick<JourneyMapLeg, 'path' | 'approximate'> {
  const approximate = { path: stops.slice(from, to + 1), approximate: true };
  if (shape.length < 2) return approximate;
  const indices: number[] = [];
  let cursor = 0;
  // Match stops in order so a shape that loops past a stop cannot select an
  // occurrence before the traveller boarded.
  for (const stop of stops.slice(0, to + 1)) {
    let nearest = Infinity;
    const distances = shape.slice(cursor).map((point) => {
      const distance = meters(stop, point);
      nearest = Math.min(nearest, distance);
      return distance;
    });
    if (nearest > 150) return approximate;
    cursor += distances.findIndex((distance) => distance <= nearest + 8);
    indices.push(cursor);
  }
  if (indices[from] >= indices[to]) return approximate;
  return { path: [stops[from], ...shape.slice(indices[from], indices[to] + 1), stops[to]] };
}

export function journeyBounds(points: Point[]): [number, number, number, number] {
  let west = points[0].lon;
  let east = west;
  let south = points[0].lat;
  let north = south;
  for (const { lon, lat } of points) {
    west = Math.min(west, lon);
    east = Math.max(east, lon);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  return [west - .00025, south - .00025, east + .00025, north + .00025];
}

export function journeyMap(db: Reader, graph: Reader, journey: Journey, origin: Place, destination: Place) {
  return Promise.all(journey.legs.map(async (leg, index): Promise<JourneyMapLeg> => {
    if (leg.kind === 'ride') {
      const [stops, trip] = await Promise.all([
        variantStops(db, leg.tripId),
        timetableReader(db, leg.tripId).first<{ shape: string | null }>('SELECT shape FROM trips WHERE id = ?', [leg.tripId]),
      ]);
      const board = stops.findIndex(({ seq }) => seq === leg.boardSeq);
      const alight = stops.findIndex(({ seq }) => seq === leg.alightSeq);
      if (board < 0 || alight <= board) {
        const ends = await Promise.all([getStop(db, leg.boardStop), getStop(db, leg.alightStop)]);
        return { route: leg.route, approximate: true, path: ends.flatMap((stop) => stop ?? []) };
      }
      return { route: leg.route, ...ridePath(stops, await shapePoints(db, trip?.shape ?? null), board, alight) };
    }
    if (leg.trace?.length && leg.trace.length >= 2) return { path: leg.trace };
    const [from, to] = await Promise.all([
      index === 0 ? origin : leg.fromStop ? getStop(db, leg.fromStop) : null,
      index === journey.legs.length - 1 ? destination : leg.toStop ? getStop(db, leg.toStop) : null,
    ]);
    if (!from || !to) return { path: [], approximate: true };
    const trace = await walkingTrace(db, graph, from, to, !!journey.wheelchair, journey.walking).catch(() => undefined);
    return trace?.length && trace.length >= 2 ? { path: trace } : { path: [from, to], approximate: true };
  }));
}
