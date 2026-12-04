import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Ride } from '../src/data/journey';
import { nextRideStop, observeRide, path, ridingPosition, sharedPlatformDeparture, stagesFor, stopWindow, walkingAdvance,
  walkingInstructions, wheelchairDetailsKnown } from '../src/data/navigation';
import type { Departure, StopVisit } from '../src/data/network';
import type { Feed } from '../src/data/realtime';

const ride: Ride = {
  kind: 'ride', from: 'Ralliement', to: 'Belle-Beille Campus', route: 'C', headsign: 'Belle-Beille Campus',
  departure: 1000, arrival: 2000, live: false, tripId: 'trip-C', date: '20261203', epoch: 0,
  boardStop: '1RALL', boardSeq: 11, alightStop: '1BBCA', alightSeq: 21, scheduledDeparture: 1000,
  boardAccess: 1, vehicleAccess: 1, alightAccess: 1,
};
const visits: StopVisit[] = Array.from({ length: 11 }, (_, i) => ({
  id: 's'+i, name: 'Arrêt '+i, code: null, lat: 47.47, lon: -.551 - i * .0004, wheelchair: 1, seq: i+11,
  arrival: 1000 + i * 100, departure: 1000 + i * 100, skipped: false,
}));

test('le suivi ouvre une étape quai puis une étape transport', () => {
  const walk = { kind: 'walk' as const, from: 'Départ', to: 'Ralliement', departure: 900, arrival: 950, meters: 80 };
  const journey = { legs: [walk, ride], departure: 900, arrival: 2000, boardings: 1 };
  assert.deepEqual(stagesFor(journey).map((stage) => stage.kind), ['walk', 'platform', 'ride']);
  assert.equal(wheelchairDetailsKnown(journey), false);
  assert.equal(wheelchairDetailsKnown({ ...journey, legs: [ride] }), true);
  assert.equal(wheelchairDetailsKnown({ ...journey, legs: [{ ...ride, alightAccess: 0 }] }), false);
});

test('la marche conserve les traversées et met en avant une voie verte documentée', () => {
  const a = { lat: 47.4700, lon: -.55 };
  const b = { lat: 47.4703, lon: -.55 };
  const c = { lat: 47.4706, lon: -.55 };
  const d = { lat: 47.4707, lon: -.55 };
  const e = { lat: 47.4710, lon: -.55 };
  const steps = walkingInstructions([
    { from: a, to: b, meters: 33, kind: path.sidewalk, access: 1 },
    { from: b, to: c, meters: 33, kind: path.sidewalk, access: 1 },
    { from: c, to: d, meters: 11, kind: path.signals, access: 0 },
    { from: d, to: e, meters: 33, kind: path.greenway, access: 1 },
  ]);
  assert.deepEqual(steps.map((step) => [step.title, step.meters, step.access]), [
    ['Continuer sur le trottoir', 66, 1],
    ['Emprunter la traversée à feux', 11, 0],
    ['Continuer sur la voie verte', 33, 1],
  ]);
  assert.equal(walkingAdvance(steps, 0, c), 1);
  assert.equal(walkingAdvance(steps, 0, a), 0);
});

test('le compte à rebours signale seulement une autre ligne au même quai dans les deux minutes', () => {
  const departure = (route: string, stop: string, time: number): Departure => ({
    route, stop, time, scheduled: time, live: true, trip: route, headsign: 'Terminus', stopName: 'Quai',
  });
  const result = sharedPlatformDeparture([
    departure('C', '1RALL', 1080), departure('A', '2RALL', 1040),
    departure('7', '1RALL', 1160), departure('4', '1RALL', 1300),
  ], 'C', '1RALL', 1080);
  assert.equal(result?.route, '7');
});

test('à bord, la position du véhicule distingue arrêt et approche', () => {
  const now = 1520;
  const feed: Feed = { header: { timestamp: now }, receivedAt: now, entity: [
    { id: 'vehicle', vehicle: { trip: { tripId: 'trip-C', startDate: '20261203' }, currentStopSequence: 16, currentStatus: 1 } },
  ] };
  assert.deepEqual(ridingPosition(ride, visits, now, feed), { index: 5, live: true, approaching: false });
  const vehicle = feed.entity![0].vehicle!;
  vehicle.currentStopSequence = 17;
  vehicle.currentStatus = 2;
  assert.deepEqual(ridingPosition(ride, visits, now, feed), { index: 5, live: true, approaching: true });
  assert.deepEqual(ridingPosition(ride, visits, now + 91, feed), { index: 6, live: false, approaching: true });
  vehicle.currentStopSequence = undefined;
  vehicle.currentStatus = undefined;
  vehicle.stopId = visits[6].id;
  vehicle.position = { latitude: visits[6].lat, longitude: visits[6].lon };
  assert.deepEqual(ridingPosition(ride, visits, now, feed), { index: 6, live: true, approaching: false });
  const dwell = visits.map((stop) => stop.seq === 17 ? { ...stop, departure: 1620 } : stop);
  assert.deepEqual(ridingPosition(ride, dwell, 1615), { index: 6, live: false, approaching: false });
});

test('la frise montre au plus six arrêts et garde la descente en dernière position', () => {
  assert.deepEqual(stopWindow(visits, 1).map(({ seq }) => seq), [12, 13, 14, 15, 16, 21]);
  assert.deepEqual(stopWindow(visits, 5).map(({ seq }) => seq), [16, 17, 18, 19, 20, 21]);
  assert.deepEqual(stopWindow(visits, 10).map(({ seq }) => seq), [21]);
  assert.deepEqual(stopWindow([], 0), []);
});

test('la position récente du téléphone détecte le trajet inter-arrêt et l’arrivée malgré un véhicule annoncé en approche', () => {
  const stops = visits.map((visit, index) => ({ ...visit, lon: -.551 - index * .002 }));
  const now = 1080;
  const feed: Feed = { header: { timestamp: now - 15 }, receivedAt: now - 15, entity: [
    { id: 'vehicle', vehicle: { trip: { tripId: ride.tripId, startDate: ride.date },
      currentStopSequence: stops[1].seq, currentStatus: 2, timestamp: now - 15 } },
  ] };
  const mid = { current: { lat: stops[0].lat, lon: (stops[0].lon + stops[1].lon) / 2, epoch: now - 8, accuracy: 9 } };
  const travelling = observeRide(ride, stops, mid, now, feed);
  assert.deepEqual(travelling, { seq: stops[0].seq, epoch: now - 8, approaching: true });
  assert.deepEqual(ridingPosition(ride, stops, now, feed, travelling), { index: 0, live: true, approaching: true });
  const atStop = { current: { ...stops[1], epoch: now, accuracy: 10 } };
  const arrived = observeRide(ride, stops, atStop, now, feed, travelling);
  assert.deepEqual(arrived, { seq: stops[1].seq, epoch: now, approaching: false });
  assert.deepEqual(ridingPosition(ride, stops, now, feed, arrived), { index: 1, live: true, approaching: false });
  assert.equal(observeRide(ride, stops, { current: { ...mid.current, epoch: now + 4 } }, now + 4, feed, arrived), undefined);
  assert.equal(observeRide(ride, stops, atStop, now + 30), undefined);
  assert.equal(observeRide(ride, stops, { current: { ...atStop.current, accuracy: 65 } }, now), undefined);

  const skipped = stops.map((stop, index) => index === 1 ? { ...stop, skipped: true } : stop);
  assert.equal(nextRideStop(skipped, 0), 2);
  const onward = { current: { ...mid.current, lon: (stops[1].lon + stops[2].lon) / 2 } };
  assert.equal(observeRide(ride, skipped, onward, now)?.seq, stops[0].seq);
});

test('le zoom piéton se resserre autour de la prochaine indication', async () => {
  const { walkingFrame } = await import('../src/data/navigation');
  const step = { start: { lat: 47.47, lon: -.55 }, point: { lat: 47.475, lon: -.55 } };
  const far = walkingFrame(step);
  const close = walkingFrame(step, { lat: 47.4749, lon: -.55 });
  assert.ok(close.zoom > far.zoom);
  assert.equal(close.center.lon, -.55);
});

test('la détection du quai attend deux positions et refuse une position ambiguë entre les côtés', async () => {
  const { atSelectedPlatform, reachedOnFoot } = await import('../src/data/navigation');
  const platform = { lat: 47.47, lon: -.550 };
  const opposite = { lat: 47.4702, lon: -.550 };
  const latest = { lat: 47.47002, lon: -.55, accuracy: 9, epoch: 1000 };
  const previous = { lat: 47.47003, lon: -.55, accuracy: 9, epoch: 996 };
  assert.equal(reachedOnFoot({ current: latest, previous }, platform, 1000), true);
  assert.equal(atSelectedPlatform({ current: latest }, platform, [opposite], 1000), false);
  assert.equal(atSelectedPlatform({ current: latest, previous }, platform, [opposite], 1000), true);
  assert.equal(atSelectedPlatform({ current: { ...latest, lat: 47.47010 }, previous }, platform, [opposite], 1000), false);
  assert.equal(atSelectedPlatform({ current: { ...latest, accuracy: 28 }, previous }, platform, [opposite], 1000), false);
});

test('le mode transport ne s’active pas avec un compte à rebours seul ou une autre course', async () => {
  const { ridingConfirmed } = await import('../src/data/navigation');
  const platform = { lat: 47.47, lon: -.550 };
  const current = { lat: 47.47062, lon: -.55, accuracy: 8, epoch: 1050 };
  const previous = { lat: 47.47031, lon: -.55, accuracy: 8, epoch: 1046 };
  const feed: Feed = { header: { timestamp: 1049 }, receivedAt: 1049, entity: [
    { id: 'vehicle', vehicle: { trip: { tripId: 'trip-C', startDate: '20261203' }, currentStopSequence: 13,
      timestamp: 1049, position: { latitude: 47.47062, longitude: -.55 } } },
  ] };
  assert.equal(ridingConfirmed({ current, previous }, ride, platform, undefined, 1050), false);
  assert.equal(ridingConfirmed({ current, previous }, ride, platform, feed, 1050), true);
  assert.equal(ridingConfirmed({ current, previous: { ...previous, lat: current.lat } }, ride, platform, feed, 1050), false);
  feed.entity![0].vehicle!.trip!.tripId = 'another-line';
  assert.equal(ridingConfirmed({ current, previous }, ride, platform, feed, 1050), false);
});

test('la descente ne s’active pas quand le véhicule approche ou annonce un arrêt sauté', async () => {
  const { descentConfirmed } = await import('../src/data/navigation');
  const exit = visits.at(-1)!;
  const pair = { current: { ...exit, accuracy: 8, epoch: 2005 }, previous: { ...exit, accuracy: 8, epoch: 2001 } };
  const feed: Feed = { header: { timestamp: 2005 }, receivedAt: 2005, entity: [
    { id: 'vehicle', vehicle: { trip: { tripId: 'trip-C', startDate: '20261203' }, currentStopSequence: exit.seq, currentStatus: 0 } },
  ] };
  assert.equal(descentConfirmed(pair, ride, exit, feed, 2005), false);
  feed.entity![0].vehicle!.currentStatus = 1;
  assert.equal(descentConfirmed(pair, ride, { ...exit, skipped: true }, feed, 2005), false);
  assert.equal(descentConfirmed(pair, ride, exit, feed, 2005), true);
});
