import type { Journey, Ride, Walk, WalkPart } from './journey';
import { meters, type Departure, type Point, type StopVisit } from './network';
import { trackedVehicle, type Feed } from './realtime';

export const path = {
  road: 0, sidewalk: 1, pedestrian: 2, greenway: 3, crossing: 4, signals: 5, island: 6, stairs: 7, marked: 8,
} as const;

export const walkingLabels: Record<number, string> = {
  [path.road]: 'Suivre la voie',
  [path.sidewalk]: 'Continuer sur le trottoir',
  [path.pedestrian]: 'Suivre le chemin piéton',
  [path.greenway]: 'Continuer sur la voie verte',
  [path.crossing]: 'Emprunter la traversée piétonne',
  [path.signals]: 'Emprunter la traversée à feux',
  [path.island]: 'Emprunter la traversée avec îlot',
  [path.stairs]: 'Prendre les escaliers',
  [path.marked]: 'Emprunter le passage piéton marqué',
};

export type Stage = { kind: 'walk'; leg: Walk } | { kind: 'platform' | 'ride'; leg: Ride };
export const stagesFor = (journey: Journey): Stage[] => journey.legs.flatMap<Stage>((leg) =>
  leg.kind === 'walk' ? [{ kind: 'walk', leg }] : [{ kind: 'platform', leg }, { kind: 'ride', leg }]);

export type WalkInstruction = {
  title: string; meters: number; point: Point; start: Point; kind: number; access: number; turn?: 'left' | 'right';
};

const isCrossing = (kind: number) => [path.crossing, path.signals, path.island, path.marked].some((item) => item === kind);
const bearing = (part: WalkPart) => Math.atan2(
  (part.to.lon - part.from.lon) * Math.cos(part.from.lat * Math.PI / 180), part.to.lat - part.from.lat,
) * 180 / Math.PI;

export function walkingInstructions(parts: WalkPart[]): WalkInstruction[] {
  const groups: WalkInstruction[] = [];
  let previousPart: WalkPart | undefined;
  for (const part of parts) {
    if (part.meters < 1) continue;
    const previous = groups.at(-1);
    const difference = previousPart ? ((bearing(part) - bearing(previousPart) + 540) % 360) - 180 : 0;
    const turn = !isCrossing(part.kind) && previousPart && part.meters > 9 && previousPart.meters > 9 && Math.abs(difference) > 48
      ? difference < 0 ? 'left' : 'right' : undefined;
    if (previous?.kind === part.kind && previous.access === part.access && !turn) {
      previous.meters += part.meters;
      previous.point = part.to;
    } else {
      const landmark = walkingLabels[part.kind] ?? walkingLabels[path.road];
      const title = turn ? `Tourner à ${turn === 'left' ? 'gauche' : 'droite'}` : landmark;
      groups.push({ title, meters: part.meters, point: part.to, start: part.from, kind: part.kind, access: part.access, turn });
    }
    previousPart = part;
  }
  return groups;
}

export function ridingPosition(ride: Ride, visits: StopVisit[], now: number, feed?: Feed) {
  let index = 0;
  for (let i = 1; i < visits.length; i++) {
    if (visits[i].departure <= now && !visits[i].skipped) index = i;
  }
  const vehicle = trackedVehicle(feed, ride.tripId, ride.date, now);
  if (!vehicle || !visits.length) return { index, live: false, approaching: false };
  const at = visits.findIndex((visit) => vehicle.currentStopSequence != null
    ? visit.seq === vehicle.currentStopSequence : visit.id === vehicle.stopId);
  if (at >= 0) {
    const approaching = vehicle.currentStatus !== 1 && at > 0;
    return { index: approaching ? at - 1 : at, live: true, approaching };
  }
  const last = visits.at(-1)!;
  if (vehicle.currentStopSequence != null && vehicle.currentStopSequence > last.seq) {
    return { index: visits.length - 1, live: true, approaching: false };
  }
  const point = vehicle.position;
  if (point) {
    const position = { lat: point.latitude, lon: point.longitude };
    const nearby = visits.filter((visit) => !visit.skipped && Math.abs(visit.departure - now) < 420)
      .sort((a, b) => meters(position, a) - meters(position, b))[0];
    if (nearby && meters(position, nearby) < 40) return { index: visits.indexOf(nearby), live: true, approaching: false };
  }
  return { index, live: false, approaching: false };
}

export const stopWindow = (visits: StopVisit[], index: number) => visits.slice(index, index + 8);

export function walkingAdvance(instructions: WalkInstruction[], active: number, point: Point) {
  const current = instructions[active];
  return current && active < instructions.length - 1 && meters(current.point, point) <= 23 ? active + 1 : active;
}

export function sharedPlatformDeparture(list: Departure[], route: string, platform: string, around: number) {
  return list.filter((departure) => departure.stop === platform && departure.route !== route &&
    Math.abs(departure.time - around) <= 120)
    .sort((a, b) => Math.abs(a.time - around) - Math.abs(b.time - around))[0];
}

export function wheelchairDetailsKnown(journey: Journey) {
  return journey.legs.every((leg) => leg.kind === 'ride'
    ? [leg.boardAccess, leg.vehicleAccess, leg.alightAccess].every((access) => access === 1)
    : !!leg.parts?.length && leg.parts.every((part) => part.meters <= 3 || part.access === 1));
}
