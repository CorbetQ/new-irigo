import { Platform } from 'react-native';
import type { JourneyMapLeg } from './journey-map';
import { journeyBounds } from './journey-map';
import { meters, type Point } from './network';
import type { SavedMap } from './trip-plan';

export const mapStyleFor = (dark: boolean) => `https://tiles.openfreemap.org/styles/${dark ? 'dark' : 'liberty'}`;

export function offlineMapArea(origin: Point, destination: Point, tracks: JourneyMapLeg[]) {
  const [west, south, east, north] = journeyBounds([origin, destination, ...tracks.flatMap(({ path }) => path)]);
  const span = meters({ lat: south, lon: west }, { lat: north, lon: east });
  const zoom = span < 5000 ? 16 : span < 15000 ? 15 : span < 50000 ? 13 : 11;
  const bounds: [number, number, number, number] = [west - .003, south - .002, east + .003, north + .002];
  return { zoom, bounds };
}

export async function downloadTripMap(id: string, origin: Point, destination: Point, tracks: JourneyMapLeg[],
  dark: boolean, onProgress: (progress: number) => void): Promise<SavedMap> {
  if (Platform.OS === 'web') throw new Error('Cartes hors ligne disponibles dans l’application');
  const { OfflineManager } = await import('@maplibre/maplibre-react-native');
  const style = mapStyleFor(dark);
  const { zoom, bounds } = offlineMapArea(origin, destination, tracks);
  const prior = (await OfflineManager.getPacks()).filter((pack) => pack.metadata.tripPlan === id);
  await Promise.all(prior.map((pack) => OfflineManager.deletePack(pack.id)));
  let packId: string | undefined;
  let timeout: ReturnType<typeof setTimeout>;
  const complete = new Promise<SavedMap>((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('Le téléchargement prend trop de temps')), 180_000);
    void OfflineManager.createPack({ mapStyle: style, bounds, minZoom: 8, maxZoom: zoom, metadata: { tripPlan: id } },
      (pack, status) => {
        if (status.state === 'complete') resolve({ packId: pack.id, style, zoom, bytes: status.completedResourceSize });
        else onProgress(Math.max(0, Math.min(99, Math.floor(status.percentage || 0))));
      }, (_, error) => reject(new Error(error.message))).then(async (pack) => {
      packId = pack.id;
      const status = await pack.status();
      if (status.state === 'complete') resolve({ packId, style, zoom, bytes: status.completedResourceSize });
      else await pack.resume();
    }).catch(reject);
  });
  try { return await complete; }
  catch (error) {
    if (packId) {
      OfflineManager.removeListener(packId);
      await OfflineManager.deletePack(packId).catch(() => {});
    }
    throw error;
  } finally { clearTimeout(timeout!); }
}

export async function removeTripMap(map?: SavedMap) {
  if (!map || Platform.OS === 'web') return;
  const { OfflineManager } = await import('@maplibre/maplibre-react-native');
  const exists = (await OfflineManager.getPacks()).some((pack) => pack.id === map.packId);
  if (exists) await OfflineManager.deletePack(map.packId);
}
