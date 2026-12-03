import { atSelectedPlatform, descentConfirmed, reachedOnFoot, reliableFix, ridingConfirmed, stagesFor,
  walkingAdvance, walkingInstructions, type LocationPair } from './navigation';
import { getStop, platforms, rideVisits, type Reader } from './network';
import type { FollowSession } from './personal';
import { predictions, type LiveData } from './realtime';

export function moveFollow(session: FollowSession, index: number) {
  const next = Math.min(stagesFor(session.journey).length, Math.max(0, index));
  return next === session.index ? session : { ...session, index: next, walkInstruction: 0, platformReady: false, rideOverride: undefined };
}

export async function progressFromLocation(session: FollowSession, reader: Reader, live: LiveData, pair: LocationPair, now: number) {
  const stage = stagesFor(session.journey)[session.index];
  if (!stage || !reliableFix(pair.current, now)) return session;
  if (stage.kind === 'walk') {
    const { leg } = stage;
    const target = leg.trace?.at(-1) ?? (leg.toStop ? await getStop(reader, leg.toStop) : undefined);
    if (target && reachedOnFoot(pair, target, now)) return moveFollow(session, session.index + 1);
    const next = walkingAdvance(walkingInstructions(leg.parts ?? []), session.walkInstruction, pair.current);
    return next === session.walkInstruction ? session : { ...session, walkInstruction: next };
  }
  const { leg } = stage;
  if (stage.kind === 'platform') {
    if (predictions(live.trip, now)(leg.tripId, leg.date, leg.boardSeq, leg.boardStop, leg.scheduledDeparture, 'departure').skipped) return session;
    const stop = await getStop(reader, leg.boardStop);
    if (!stop) return session;
    if (session.platformReady) return ridingConfirmed(pair, leg, stop, live.vehicle, now) ? moveFollow(session, session.index + 1) : session;
    const other = (await platforms(reader, stop)).filter((place) => place.id !== stop.id);
    return atSelectedPlatform(pair, stop, other, now) ? { ...session, platformReady: true } : session;
  }
  const visits = await rideVisits(reader, leg.tripId, leg.alightSeq, leg.alightSeq, leg.epoch, leg.date, now, live.trip);
  return visits[0] && descentConfirmed(pair, leg, visits[0], live.vehicle, now) ? moveFollow(session, session.index + 1) : session;
}
