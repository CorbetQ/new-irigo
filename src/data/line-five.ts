// Irigo publishes both directions of the AquaVita loop under one GTFS route.
export const lineFive = '05';
export const lineFiveDirections = [
  { id: '05a', name: '5a', label: 'AquaVita · Sens A', direction: 0 },
  { id: '05b', name: '5b', label: 'AquaVita · Sens B', direction: 1 },
] as const;

export function lineFiveDirection(id?: string) {
  return lineFiveDirections.find((line) => line.id === id);
}

export function timetableLine(id?: string) {
  const branch = lineFiveDirection(id);
  return { route: branch ? lineFive : id ?? null, direction: branch?.direction ?? null };
}

export function lineFiveHeadsign(headsign: string) {
  const match = /^(?:sens\s+([ab])\s*:\s*5[ab]\s+aquavita|aquavita\s*·\s*sens\s+([ab]))$/iu.exec(headsign.trim());
  if (match) return lineFiveDirections.find((line) => line.name === `5${(match[1] ?? match[2]).toLowerCase()}`);
}

export function displayLineIds(ids: string[]) {
  return [...new Set(ids.flatMap((id) => id === lineFive ? lineFiveDirections.map((line) => line.id) : [id]))];
}
