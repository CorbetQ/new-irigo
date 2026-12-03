import type { Point, Reader } from './network';

export type PlanKind = 'green' | 'water' | 'building' | 'street' | 'avenue' | 'trail' | 'rail' | 'platform' | 'shelter' | 'crossing';
export type PlanFeature = { id: number; kind: PlanKind; area: number; name: string | null; points: Point[] };

export const cityBackdropCenter = { lon: -.557, lat: 47.474 };

export function stationFrame(selected: Point, bays: Point[] = []) {
  const stops = [selected, ...bays];
  const lons = stops.map((stop) => stop.lon);
  const lats = stops.map((stop) => stop.lat);
  const center = { lon: (Math.min(...lons) + Math.max(...lons)) / 2, lat: (Math.min(...lats) + Math.max(...lats)) / 2 };
  const lonScale = 111_195 * Math.cos(center.lat * Math.PI / 180);
  const offsets = stops.map((stop) => ({ x: (stop.lon - center.lon) * lonScale, y: (center.lat - stop.lat) * 111_195 }));
  return {
    center, lonScale,
    halfWidth: Math.max(79, ...offsets.map(({ x }) => Math.abs(x) + 35)),
    halfHeight: Math.max(68, ...offsets.map(({ y }) => Math.abs(y) + 35)),
  };
}

async function mapFeatures(db: Reader, center: Point, width: number, height: number, detail: 'station' | 'city') {
  const cityLayers = `AND (kind IN ('water', 'avenue') OR (kind IN ('street', 'green') AND name IS NOT NULL))`;
  const features = await db.all<Omit<PlanFeature, 'points'> & { geometry: string }>(`
    SELECT id, kind, area, name, geometry FROM station_feature
    WHERE west <= ? AND east >= ? AND south <= ? AND north >= ?
    ${detail === 'city' ? cityLayers : ''}
  `, [center.lon + width, center.lon - width, center.lat + height, center.lat - height]);
  return features.map(({ geometry, ...feature }) => {
    const deltas = JSON.parse(geometry) as number[];
    const points: Point[] = [];
    let lon = 0;
    let lat = 0;
    for (let i = 0; i < deltas.length; i += 2) {
      lon += deltas[i];
      lat += deltas[i + 1];
      points.push({ lon: lon / 1e6, lat: lat / 1e6 });
    }
    return { ...feature, points };
  });
}

export function stationFeatures(db: Reader, { center, lonScale, halfWidth, halfHeight }: ReturnType<typeof stationFrame>) {
  const reach = 2.4 * Math.max(halfWidth, halfHeight);
  return mapFeatures(db, center, reach / lonScale, reach / 111_195, 'station');
}

export function cityBackdropFeatures(db: Reader) {
  return mapFeatures(db, cityBackdropCenter, .019, .008, 'city');
}
