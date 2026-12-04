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

type RidePosition = { index: number; live: boolean; approaching: boolean };
export type RideObservation = { seq: number; epoch: number; approaching: boolean };

export const nextRideStop = (visits: StopVisit[], index: number) =>
  visits.findIndex((visit, offset) => offset > index && !visit.skipped);

function scheduledRidePosition(visits: StopVisit[], now: number): RidePosition {
  let index = 0;
  for (let i = 1; i < visits.length; i++) {
    if (visits[i].arrival <= now && !visits[i].skipped) index = i;
  }
  const stop = visits[index];
  return { index, live: false, approaching: !!stop && nextRideStop(visits, index) >= 0 &&
    now > Math.max(stop.departure, stop.arrival + 8) };
}

function vehicleRidePosition(visits: StopVisit[], vehicle: NonNullable<ReturnType<typeof trackedVehicle>>, now: number): RidePosition | undefined {
  const sequence = vehicle.currentStopSequence;
  const at = visits.findIndex((visit) => sequence != null ? visit.seq === sequence : visit.id === vehicle.stopId);
  const point = vehicle.position && { lat: vehicle.position.latitude, lon: vehicle.position.longitude };
  if (point && at >= 0 && vehicle.currentStatus == null) {
    // Irigo can report the next stop and coordinates without a stop status.
    const match = positionNearRoute(visits, point, at, Math.max(0, at - 1), at + 1, 27);
    if (match) return { ...match, live: true };
  }
  if (at >= 0 || (sequence != null && sequence > visits.at(-1)!.seq)) {
    let index = at < 0 ? visits.length - 1 : at;
    const approaching = at > 0 && (vehicle.currentStatus !== 1 || visits[at].skipped);
    if (approaching) index--;
    while (index > 0 && visits[index].skipped) index--;
    return { index, live: true, approaching: approaching && nextRideStop(visits, index) >= 0 };
  }
  if (point) {
    const scheduled = scheduledRidePosition(visits, now);
    const match = positionNearRoute(visits, point, scheduled.index, 0, visits.length, 32);
    if (match) return { ...match, live: true };
  }
}

export function ridingPosition(ride: Ride, visits: StopVisit[], now: number, feed?: Feed, observed?: RideObservation): RidePosition {
  const scheduled = scheduledRidePosition(visits, now);
  if (!visits.length) return scheduled;
  const vehicle = trackedVehicle(feed, ride.tripId, ride.date, now);
  const reportedAt = vehicle?.timestamp ?? feed?.header.timestamp ?? 0;
  const reported = vehicle && vehicleRidePosition(visits, vehicle, now);
  const observedIndex = visits.findIndex((visit) => !visit.skipped && visit.seq === observed?.seq);
  if (!observed || observedIndex < 0) return reported ?? scheduled;
  const seen = { index: observedIndex, approaching: observed.approaching && nextRideStop(visits, observedIndex) >= 0,
    live: now - observed.epoch <= 35 };
  const order = (position: RidePosition) => position.index * 2 + Number(position.approaching);
  if (reported && order(reported) >= order(seen) && (!seen.live || reportedAt >= observed.epoch - 5)) return reported;
  if (seen.live) return seen;
  return order(scheduled) >= order(seen) ? scheduled : seen;
}

function positionNearRoute(
  visits: StopVisit[], point: Point, expected: number, first: number, end: number, stopRadius: number, departed = false,
) {
  let closestStop: { index: number; score: number } | undefined;
  for (let index = first; index < end; index++) {
    if (visits[index].skipped || index === first && departed) continue;
    const distance = meters(point, visits[index]);
    const score = distance + Math.abs(index - expected) * 2;
    if (distance <= stopRadius && score < (closestStop?.score ?? Infinity)) closestStop = { index, score };
  }
  if (closestStop) return { index: closestStop.index, approaching: false };

  let closestSegment: { index: number; score: number } | undefined;
  let served = first;
  const lastServed = visits.findLastIndex((stop) => !stop.skipped);
  for (let index = first; index < end - 1; index++) {
    const from = visits[index];
    const to = visits[index + 1];
    if (!from.skipped) served = index;
    if (visits[served].skipped || served >= lastServed) continue;
    const length = meters(from, to);
    if (length < 15) continue;
    const fromDistance = meters(point, from);
    const toDistance = meters(point, to);
    const along = (fromDistance ** 2 + length ** 2 - toDistance ** 2) / (2 * length);
    if (along <= 0 || along >= length) continue;
    const lateral = Math.sqrt(Math.max(0, fromDistance ** 2 - along ** 2));
    const score = lateral + Math.abs(served - expected) * 3;
    if (lateral < 45 && score < (closestSegment?.score ?? Infinity)) closestSegment = { index: served, score };
  }
  return closestSegment && { index: closestSegment.index, approaching: true };
}

export function observeRide(
  ride: Ride, visits: StopVisit[], pair: LocationPair | undefined, now: number, feed?: Feed, previous?: RideObservation,
): RideObservation | undefined {
  const point = pair?.current;
  if (!point || !reliableFix(point, now) || point.accuracy > 32 || point.epoch <= (previous?.epoch ?? 0)) return;
  const hint = ridingPosition(ride, visits, now, feed, previous);
  const first = Math.max(0, visits.findIndex((visit) => !visit.skipped && visit.seq === previous?.seq));
  const end = Math.min(visits.length, Math.max(first, hint.index) + 4);
  const position = positionNearRoute(visits, point, hint.index, first, end, Math.max(19, 30 - point.accuracy / 4),
    !!previous?.approaching && previous.seq === visits[first]?.seq);
  if (!position) return;
  const seq = visits[position.index].seq;
  if (seq === previous?.seq && position.approaching === previous.approaching && point.epoch - previous.epoch < 15) return;
  return { seq, approaching: position.approaching, epoch: point.epoch };
}

export function stopWindow(visits: StopVisit[], index: number) {
  const destination = visits.at(-1);
  return destination && visits.length - index > 6
    ? [...visits.slice(index, index + 5), destination]
    : visits.slice(index);
}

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
