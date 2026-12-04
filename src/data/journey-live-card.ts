import { nextRideStop, ridingPosition, stagesFor, walkingInstructions } from './navigation';
import { lineFiveHeadsign } from './line-five';
import { rideVisits, type Reader } from './network';
import type { FollowSession } from './personal';
import { predictions, type LiveData } from './realtime';
import { clock } from './time';

export type JourneyLiveCard = {
  phase: 'walk' | 'platform' | 'ride';
  heading: string;
  target: string;
  detail: string;
  line: string;
  step: number;
  total: number;
  progress: number;
  updatedAt: number;
  expiresAt: number;
  countdownAt: number;
};

export function journeyLiveExpiry(session: FollowSession) {
  return Math.max(session.startedAt + 3600, session.journey.arrival + 1800);
}

export async function journeyLiveCard(session: FollowSession, reader: Reader | undefined, live: LiveData, now: number): Promise<JourneyLiveCard | undefined> {
  const stages = stagesFor(session.journey);
  const stage = stages[session.index];
  const expiresAt = journeyLiveExpiry(session);
  if (!stage || now >= expiresAt) return;
  const base = {
    phase: stage.kind,
    step: session.index + 1,
    total: stages.length,
    progress: Math.round(session.index * 100 / stages.length),
    updatedAt: now,
    expiresAt,
    countdownAt: 0,
    line: '',
  };
  if (stage.kind === 'walk') {
    const step = walkingInstructions(stage.leg.parts ?? [])[session.walkInstruction];
    return { ...base, heading: 'À pied', target: stage.leg.to,
      detail: step?.title ?? 'Ouvre le suivi pour voir le chemin.' };
  }
  const { leg } = stage;
  const direction = lineFiveHeadsign(leg.headsign)?.label ?? (leg.headsign || leg.to);
  const line = session.routeNames.find((item) => item.id === leg.route)?.name ?? leg.route;
  if (stage.kind === 'platform') {
    const departure = predictions(live.trip, now)(leg.tripId, leg.date, leg.boardSeq, leg.boardStop, leg.scheduledDeparture, 'departure');
    const detail = departure.skipped ? 'Départ indisponible' : departure.time <= now ? `${clock(departure.time)} · vérifier le départ`
      : `${clock(departure.time)} · ${departure.live ? 'estimé en direct' : 'horaire théorique'}`;
    return { ...base, line, heading: `À quai · ${line}`, target: `${leg.from} → ${direction}`, detail,
      countdownAt: departure.skipped ? 0 : departure.time };
  }
  const visits = reader ? await rideVisits(reader, leg.tripId, leg.boardSeq, leg.alightSeq, leg.epoch, leg.date, now, live.trip) : [];
  const position = ridingPosition(leg, visits, now, live.vehicle, session.rideObservation);
  const index = Math.min(session.rideOverride ?? position.index, Math.max(0, visits.length - 1));
  const current = visits[index];
  const next = visits[nextRideStop(visits, index)];
  const exit = visits.at(-1);
  const detail = exit?.skipped ? 'Arrêt de descente non desservi' : exit?.seq === current?.seq && exit
    ? 'Descendre à cet arrêt' : next && position.approaching && session.rideOverride === undefined
      ? `En route vers ${next.name}${position.live ? '' : ' · estimé'}`
      : current ? `${session.rideOverride !== undefined ? 'Arrêt choisi' : position.live ? 'À l’arrêt' : 'Arrêt actuel estimé'} · ${current.name}`
        : 'Ouvre le suivi pour voir les arrêts.';
  return { ...base, line, heading: `À bord · ${line}`, target: `Descendre à ${leg.to}`, detail };
}
