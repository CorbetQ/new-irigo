import { minimumTransferSeconds, type Journey } from './journey';
import { nextRideStop, stagesFor } from './navigation';
import type { StopVisit } from './network';
import type { FollowSession } from './personal';
import { predictions, type Feed } from './realtime';

export function firstDeparture(journey: Journey, feed: Feed | undefined, now: number) {
  const ride = journey.legs.find((leg) => leg.kind === 'ride');
  if (!ride) return { time: journey.departure, live: false, skipped: false };
  const predicted = predictions(feed, now)(ride.tripId, ride.date, ride.boardSeq, ride.boardStop, ride.scheduledDeparture, 'departure');
  return { ...predicted, time: predicted.live ? predicted.time : ride.departure };
}

export function departureReminder(journey: Journey, marginMinutes: number, feed: Feed | undefined, now: number) {
  const departure = firstDeparture(journey, feed, now);
  const ride = journey.legs.findIndex((leg) => leg.kind === 'ride');
  const walking = ride > 0 ? journey.legs.slice(0, ride)
    .reduce((sum, leg) => sum + leg.arrival - leg.departure, 0) : 0;
  return { ...departure, leaveAt: departure.time - walking - marginMinutes * 60 };
}

export function journeyDisruption(session: FollowSession, feed: Feed | undefined, now: number) {
  const stages = stagesFor(session.journey);
  const current = stages[session.index];
  if (!current) return;
  const predict = predictions(feed, now);
  let readyAt = now;
  let transferring = current.kind === 'ride';
  for (const stage of stages.slice(session.index)) {
    const { leg } = stage;
    if (leg.kind === 'walk') {
      readyAt += stage === current ? 0 : leg.arrival - leg.departure;
      continue;
    }
    if (stage.kind === 'platform') {
      const entry = predict(leg.tripId, leg.date, leg.boardSeq, leg.boardStop, leg.scheduledDeparture, 'departure');
      if (entry.skipped) return 'Le départ prévu a été supprimé ou ne dessert plus cet arrêt.';
      const time = entry.live ? entry.time : leg.departure;
      if (now > time + 90) return 'L’heure du départ est passée.';
      if (transferring && readyAt + (session.journey.walking?.transferSeconds ?? minimumTransferSeconds) > time) return 'La prochaine correspondance risque d’être manquée.';
    } else {
      const exit = predict(leg.tripId, leg.date, leg.alightSeq, leg.alightStop, leg.scheduledArrival ?? leg.arrival, 'arrival');
      if (exit.skipped) return 'L’arrêt prévu à la descente est annoncé non desservi.';
      readyAt = Math.max(now, exit.live ? exit.time : leg.arrival);
      transferring = true;
    }
  }
}

export function oneStopBefore(visits: StopVisit[], index: number, exitSequence: number) {
  const next = nextRideStop(visits, index);
  return next >= 0 && visits[next].seq === exitSequence;
}
