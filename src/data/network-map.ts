import { groupStops, shapePoints, variants, variantStops, type Point, type Reader, type Route, type Stop } from './network';
import type { LineItinerary } from './itineraries';

type Track = { id: string; color: string; path: Point[] };
type MapNetwork = { routes: Track[]; stops: Stop[] };

// Une station peut avoir plusieurs quais et être partagée par plusieurs lignes.
// La fiche d’arrêt permet ensuite de consulter chaque direction.
function stations(stops: Stop[]) {
  return groupStops(stops, stops.length);
}

async function track(db: Reader, line: Route, shape: string | null, stops: Stop[], id: string): Promise<Track> {
  const path = await shapePoints(db, shape);
  return { id, color: `#${line.color || '6224B9'}`, path: path.length > 1 ? path : stops };
}

export async function tramNetwork(db: Reader, lines: Route[]): Promise<MapNetwork> {
  const trams = await Promise.all(lines.filter(line => line.mode === 0).map(async line => {
    const [main] = await variants(db, line.id);
    if (!main) return;
    const stops = await variantStops(db, main.trip);
    return { route: await track(db, line, main.shape, stops, line.id), stops };
  }));
  return {
    routes: trams.flatMap(item => item ? [item.route] : []),
    stops: stations(trams.flatMap(item => item?.stops ?? [])),
  };
}

export async function lineNetwork(db: Reader, line: Route, ways: LineItinerary[]): Promise<MapNetwork> {
  // Un même terminus peut être desservi par plusieurs tracés (9 via ZI ou Hippodrome).
  const paths = new Map<string, Promise<Track>>();
  for (const { patterns } of ways) {
    for (const { shape, stops } of patterns) {
      const key = shape ?? JSON.stringify(stops.map(stop => stop.id));
      if (!paths.has(key)) paths.set(key, track(db, line, shape, stops, `${line.id}-${paths.size}`));
    }
  }
  return {
    routes: await Promise.all(paths.values()),
    stops: stations(ways.flatMap(way => way.stops)),
  };
}

export function visibleStations(stops: Stop[], enabled: boolean, focused?: Stop) {
  if (!focused) return enabled ? stops : [];
  return enabled ? stations([focused, ...stops]) : [focused];
}
