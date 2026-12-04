import { occupancyReporter } from './personal-store';
import { tripService } from './trip-share';

export type OccupancyLevel = 'low' | 'medium' | 'high';
export type Run = { trip: string; date: string; route?: string };
export type Occupancy = { level: OccupancyLevel | null; votes: number; seen: number | null };
export const occupancyLabels: Record<OccupancyLevel, string> = {
  low: 'Places libres', medium: 'Debout', high: 'Très rempli',
};

const endpoint = `${tripService}/api/v1/occupancy`;

async function request(path: string, init?: RequestInit) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  try {
    const response = await fetch(path, { ...init, signal: controller.signal });
    if (response.status === 429) throw new Error('Un signalement vient d’être envoyé. Réessaie dans un moment.');
    if (!response.ok) throw new Error('L’affluence est indisponible pour le moment.');
    return await response.json();
  } finally { clearTimeout(timeout); }
}

export async function readOccupancy(run: Run): Promise<Occupancy> {
  const data = await request(`${endpoint}?trip=${encodeURIComponent(run.trip)}&day=${encodeURIComponent(run.date)}`) as Occupancy;
  if (!Number.isInteger(data.votes) || data.votes < 0 || data.level !== null && !Object.hasOwn(occupancyLabels, data.level)) {
    throw new Error('Affluence indisponible');
  }
  return data;
}

export async function reportOccupancy(run: Run, level: OccupancyLevel) {
  await request(endpoint, { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ trip: run.trip, day: run.date, level, device: await occupancyReporter() }) });
}
