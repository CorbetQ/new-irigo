import type { Point, Reader } from './network';

export type PlanKind = 'green' | 'water' | 'building' | 'street' | 'avenue' | 'trail' | 'rail' | 'platform' | 'shelter' | 'crossing';
export type PlanFeature = { id: number; kind: PlanKind; area: number; name: string | null; points: Point[] };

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

export async function stationFeatures(db: Reader, { center, lonScale, halfWidth, halfHeight }: ReturnType<typeof stationFrame>) {
  const reach = 2.4 * Math.max(halfWidth, halfHeight);
  const metersX = reach / lonScale;
  const metersY = reach / 111_195;
  const features = await db.all<Omit<PlanFeature, 'points'> & { geometry: string }>(`
    SELECT id, kind, area, name, geometry FROM station_feature
    WHERE west <= ? AND east >= ? AND south <= ? AND north >= ?
  `, [center.lon + metersX, center.lon - metersX, center.lat + metersY, center.lat - metersY]);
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
