import { atSelectedPlatform, descentConfirmed, observeRide, reachedOnFoot, reliableFix, ridingConfirmed, stagesFor,
  walkingAdvance, walkingInstructions, type LocationPair, type RideObservation } from './navigation';
import { getStop, platforms, rideVisits, type Reader } from './network';
import type { FollowSession } from './personal';
import { predictions, type LiveData } from './realtime';

export function moveFollow(session: FollowSession, index: number) {
  const next = Math.min(stagesFor(session.journey).length, Math.max(0, index));
  return next === session.index ? session : { ...session, index: next, walkInstruction: 0,
    platformReady: false, rideOverride: undefined, rideObservation: undefined };
}

export function recordRideObservation(session: FollowSession, observation: RideObservation) {
  const previous = session.rideObservation;
  if (session.rideOverride !== undefined || previous && (previous.epoch >= observation.epoch || previous.seq > observation.seq ||
    previous.seq === observation.seq && previous.approaching && !observation.approaching)) return session;
  return { ...session, rideObservation: observation };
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
  const visits = await rideVisits(reader, leg.tripId, leg.boardSeq, leg.alightSeq, leg.epoch, leg.date, now, live.trip);
  const exit = visits.at(-1);
  if (exit?.seq === leg.alightSeq && descentConfirmed(pair, leg, exit, live.vehicle, now)) return moveFollow(session, session.index + 1);
  const observation = observeRide(leg, visits, pair, now, live.vehicle, session.rideObservation);
  return observation ? recordRideObservation(session, observation) : session;
}
