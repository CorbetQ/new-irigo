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
  title: string; meters: number; point: Point; start: Point; trace: Point[]; kind: number; access: number; turn?: 'left' | 'right';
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
      previous.trace.push(part.to);
    } else {
      const landmark = walkingLabels[part.kind] ?? walkingLabels[path.road];
      const title = turn ? `Tourner à ${turn === 'left' ? 'gauche' : 'droite'}` : landmark;
      groups.push({ title, meters: part.meters, point: part.to, start: part.from, trace: [part.from, part.to], kind: part.kind, access: part.access, turn });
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

export type LocationFix = Point & { accuracy: number; epoch: number };
export type LocationPair = { current: LocationFix; previous?: LocationFix };

export function reliableFix(point: LocationFix | undefined, now: number) {
  return !!point && point.accuracy > 0 && point.accuracy <= 40 && now - point.epoch < 18 && now - point.epoch > -4;
}

function twoFixes(pair: LocationPair | undefined, now: number) {
  if (!pair?.previous || !reliableFix(pair.current, now) || !reliableFix(pair.previous, now)) return;
  const elapsed = pair.current.epoch - pair.previous.epoch;
  if (elapsed < 2 || elapsed > 16) return;
  return { current: pair.current, previous: pair.previous, speed: meters(pair.current, pair.previous) / elapsed };
}

export function reachedOnFoot(pair: LocationPair | undefined, target: Point, now: number) {
  const fix = twoFixes(pair, now);
  return !!fix && fix.current.accuracy <= 25 && fix.previous.accuracy <= 25 &&
    meters(fix.current, target) < 27 && meters(fix.previous, target) < 32;
}

export function atSelectedPlatform(pair: LocationPair | undefined, target: Point, otherPlatforms: Point[], now: number) {
  const fix = twoFixes(pair, now);
  if (!fix) return false;
  return [fix.current, fix.previous].every((sample) => {
    const distance = meters(sample, target);
    return sample.accuracy <= 22 && distance <= 23 &&
      otherPlatforms.every((other) => meters(sample, other) > distance + Math.max(6, sample.accuracy * .65));
  });
}

export function ridingConfirmed(pair: LocationPair | undefined, ride: Ride, platform: Point, feed: Feed | undefined, now: number) {
  const fix = twoFixes(pair, now);
  const vehicle = trackedVehicle(feed, ride.tripId, ride.date, now);
  if (!fix || fix.speed < 2.2 || !vehicle?.position || Math.abs(now - (vehicle.timestamp ?? feed!.header.timestamp ?? 0)) > 42) return false;
  if (vehicle.currentStopSequence != null && vehicle.currentStopSequence <= ride.boardSeq) return false;
  const position = { lat: vehicle.position.latitude, lon: vehicle.position.longitude };
  return meters(position, platform) > 48 && meters(fix.current, platform) > 43 &&
    meters(fix.current, position) < 70 && meters(fix.previous, position) < 110;
}

export function descentConfirmed(
  pair: LocationPair | undefined, ride: Ride, exit: StopVisit, feed: Feed | undefined, now: number,
) {
  const fix = twoFixes(pair, now);
  if (!fix || exit.skipped || fix.speed > 2.45 || fix.current.accuracy > 27 ||
    meters(fix.current, exit) > 36 || meters(fix.previous, exit) > 45) return false;
  const vehicle = trackedVehicle(feed, ride.tripId, ride.date, now);
  const sequence = vehicle?.currentStopSequence;
  if (sequence != null) {
    return sequence === exit.seq && vehicle?.currentStatus === 1 ||
      sequence > exit.seq && meters(fix.current, exit) < 25;
  }
  return now >= exit.arrival - 20 && now <= exit.arrival + 170 && meters(fix.current, exit) < 25;
}

export function walkingFrame(instruction: Pick<WalkInstruction, 'start' | 'point'>, current?: Point) {
  const origin = current ?? instruction.start;
  const endpoint = instruction.point;
  const round = (value: number) => Math.round(value * 10000) / 10000;
  const distance = meters(origin, endpoint);
  return {
    center: { lat: round((origin.lat + endpoint.lat) / 2), lon: round((origin.lon + endpoint.lon) / 2) },
    zoom: distance <= 36 ? 18.5 : distance <= 90 ? 17.6 : distance <= 200 ? 16.9 : distance <= 420 ? 15.9 : 14.8,
  };
}
