import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { chooseDiscovery, discoveryPlaces, type Discovery } from '../src/data/discovery';
import { progressFromLocation } from '../src/data/follow-progress';
import type { Ride } from '../src/data/journey';
import { journeyLiveCard, journeyLiveExpiry } from '../src/data/journey-live-card';
import type { Reader } from '../src/data/network';
import { annualStats, completeTrip, splitSavedFollowLines, type FollowSession } from '../src/data/personal';
import { readPreferences } from '../src/data/preferences';
import { getNotices, type Feed } from '../src/data/realtime';
import { localDeparture } from '../src/data/time';
import { noticeFingerprint, trafficCandidates } from '../src/data/traffic';

const now = localDeparture('2026-12-03', '11:00');
const ride: Ride = {
  kind: 'ride', route: '01C', from: 'Foch–Maison Bleue', to: 'Belle-Beille Campus', headsign: 'Belle-Beille Campus',
  tripId: 'trip-C', date: '20261203', epoch: now - 11 * 3600, boardStop: '1FMBL', alightStop: '1BBCA', boardSeq: 11, alightSeq: 19,
  departure: now + 240, scheduledDeparture: now + 240, arrival: now + 950, live: false, vehicleAccess: 1, boardAccess: 1, alightAccess: 1,
};
const target = { lat: 47.47519, lon: -.58890 };
const walk = { kind: 'walk' as const, from: ride.to, to: 'Bibliothèque', meters: 425, departure: ride.arrival,
  arrival: now + 1240, trace: [target] };
const session: FollowSession = {
  id: 'suivi-1', revision: 1, startedAt: now, journey: { legs: [ride, walk], departure: now, arrival: walk.arrival, boardings: 1 },
  origin: { name: 'Ma position', lat: 47.471, lon: -.549 }, destination: { ...target, name: walk.to },
  index: 0, walkInstruction: 0, platformReady: true, liveMode: 'background', routeNames: [{ id: '01C', name: 'C', mode: 0 }],
};

test('les préférences existantes sont conservées et les alertes filtrent les échéances et favoris', () => {
  const prefs = readPreferences('{"theme":"dark","lines":["01C"],"stops":["1FMBL"]}');
  assert.deepEqual(prefs, { theme: 'dark', lines: ['01C'], stops: ['1FMBL'], traffic: 'off', showSchoolLines: true });
  const active = [{ start: now - 60, end: now + 200 }];
  const near = [{ start: now + 3600 }];
  const far = [{ start: now - 100, end: now - 10 }, { start: now + 2 * 86_400 }];
  const notice = (id: string, routeId?: string, stopId?: string, activePeriod: { start: number; end?: number }[] = active) => ({ id,
    alert: { informedEntity: [{ routeId, stopId }], activePeriod, headerText: { translation: [{ text: id }] } },
  });
  const feed: Feed = { header: { timestamp: now }, receivedAt: now, entity: [
    notice('autre ligne', '04'), notice('tous'), notice('mon quai', undefined, '1FMBL'),
    notice('ma ligne', '01C', undefined, near), notice('trop tôt', '01C', undefined, far),
  ] };
  assert.deepEqual(trafficCandidates(feed, prefs, now), []);
  const enabled = { ...prefs, traffic: 'favorites' as const };
  assert.deepEqual(trafficCandidates(feed, enabled, now).map(({ id }) => id), ['tous', 'mon quai', 'ma ligne']);
  assert.equal(trafficCandidates(feed, { ...enabled, traffic: 'network' }, now).length, 4);
  assert.deepEqual(trafficCandidates(feed, enabled, now + 601), []);
  const original = getNotices(feed)[0];
  assert.equal(noticeFingerprint(original), noticeFingerprint({ ...original, id: 'nouvel-id', title: ' AUTRE   LIGNE ' }));
  assert.notEqual(noticeFingerprint(original), noticeFingerprint({ ...original, periods: near.map(({ start }) => ({ start: start + 86_400 })) }));
});

test('un favori de la 5 se reporte sur les deux sens et le suivi en cours retrouve son sens', async () => {
  const prefs = readPreferences('{"lines":["05","05a"],"showSchoolLines":false,"traffic":"favorites"}');
  assert.deepEqual(prefs.lines, ['05a', '05b']);
  assert.equal(prefs.showSchoolLines, false);
  const feed: Feed = { header: { timestamp: now }, receivedAt: now, entity: [{
    id: 'deviation', alert: { informedEntity: [{ routeId: '05' }], headerText: { translation: [{ text: 'Déviation de la 5' }] } },
  }] };
  assert.equal(trafficCandidates(feed, { ...prefs, lines: ['05b'] }, now).length, 1);
  const follow = splitSavedFollowLines({ ...session,
    journey: { ...session.journey, legs: [{ ...ride, route: '05', headsign: 'Sens B : 5B AquaVita' }] },
    routeNames: [{ id: '05', name: '5', mode: 3 }],
  });
  assert.equal((await journeyLiveCard(follow, undefined, {}, now))?.line, '5b');
});

test('le tirage porte sur les arrêts distincts et évite le dernier arrêt si possible', () => {
  const item = (index: number, name: string): Discovery => ({ place: discoveryPlaces[index],
    stop: { id: String(index), name, lat: 47.47, lon: -.55, code: null, wheelchair: 1, distance: 150 },
  });
  const pool = [item(0, 'Château'), item(1, 'Château'), item(2, 'Saint-Serge')];
  assert.equal(chooseDiscovery([], 'Château', () => 0), undefined);
  assert.equal(chooseDiscovery(pool, undefined, () => .8)?.stop.name, 'Saint-Serge');
  assert.equal(chooseDiscovery(pool, 'Château', () => 0)?.place.id, discoveryPlaces[2].id);
  assert.equal(chooseDiscovery(pool.slice(0, 2), 'Château', () => .8)?.place.id, discoveryPlaces[1].id);
});

test('le suivi verrouillé distingue horaire théorique, estimation Irigo et départ annulé', async () => {
  const scheduled = await journeyLiveCard(session, undefined, {}, now);
  assert.equal(scheduled?.countdownAt, ride.scheduledDeparture);
  assert.match(scheduled!.detail, /horaire théorique/);
  assert.equal(scheduled?.target, 'Foch–Maison Bleue → Belle-Beille Campus');
  const feed: Feed = { header: { timestamp: now }, receivedAt: now, entity: [{ id: 'course',
    tripUpdate: { trip: { tripId: ride.tripId, startDate: ride.date }, delay: 120 },
  }] };
  const estimated = await journeyLiveCard(session, undefined, { trip: feed }, now);
  assert.equal(estimated?.countdownAt, ride.scheduledDeparture + 120);
  assert.match(estimated!.detail, /estimé en direct/);
  feed.entity![0].tripUpdate!.trip.scheduleRelationship = 3;
  const canceled = await journeyLiveCard(session, undefined, { trip: feed }, now);
  assert.equal(canceled?.countdownAt, 0);
  assert.equal(canceled?.detail, 'Départ indisponible');
  assert.equal((await journeyLiveCard({ ...session, index: 1 }, undefined, {}, now))?.target, 'Descendre à Belle-Beille Campus');
  assert.equal(await journeyLiveCard(session, undefined, {}, journeyLiveExpiry(session)), undefined);
});

test('le suivi verrouillé reprend la progression détectée à bord par le téléphone', async () => {
  const rows = [
    { id: ride.boardStop, name: ride.from, seq: ride.boardSeq, lat: 47.471, lon: -.551, time: ride.departure },
    { id: 'm', name: 'Arrêt suivant', seq: 12, lat: 47.471, lon: -.553, time: now + 420 },
    { id: ride.alightStop, name: ride.to, seq: ride.alightSeq, lat: 47.471, lon: -.556, time: ride.arrival },
  ].map(({ time, ...stop }) => ({ ...stop, arrival: time - ride.epoch, departure: time - ride.epoch, code: null, wheelchair: 1 }));
  const reader: Reader = { all: async <T>() => rows as T[], first: async () => null };
  const clock = now + 360;
  const aboard = { ...session, index: 1 };
  const moving = await progressFromLocation(aboard, reader, {},
    { current: { lat: 47.471, lon: -.552, epoch: clock, accuracy: 10 } }, clock);
  assert.equal(moving.index, aboard.index);
  assert.equal((await journeyLiveCard(moving, reader, {}, clock))?.detail, 'En route vers Arrêt suivant');
  const reached = await progressFromLocation(moving, reader, {},
    { current: { lat: 47.471, lon: -.553, epoch: clock + 10, accuracy: 10 } }, clock + 10);
  assert.equal((await journeyLiveCard(reached, reader, {}, clock + 10))?.detail, 'À l’arrêt · Arrêt suivant');
});

test('l’arrivée à pied exige deux positions et le résumé ne conserve pas le point GPS initial', async () => {
  const last = { ...session, index: 2 };
  const arrival = walk.arrival;
  const fix = { ...target, accuracy: 10, epoch: arrival };
  const emptyReader: Reader = { all: async () => [], first: async () => null };
  assert.equal(await progressFromLocation(last, emptyReader, {}, { current: fix }, arrival), last);
  const complete = await progressFromLocation(last, emptyReader, {}, { current: fix, previous: { ...fix, epoch: arrival - 5 } }, arrival);
  assert.equal(complete.index, 3);
  const trip = completeTrip(complete, arrival);
  assert.equal(trip.from.name, 'Ma position');
  assert.equal(trip.from.place, undefined);
  assert.deepEqual(trip.to.place, { ...target, name: walk.to, stop: undefined });
  assert.equal(trip.walkMeters, 425);
  assert.equal(trip.rides[0].route.name, 'C');
});

test('le récap agrège à l’heure d’Angers et compte une série de jours sans doubler une journée', () => {
  const sample = completeTrip(session, now + 1200);
  const dates = ['2026-12-31T23:10:00Z', '2027-01-02T05:30:00Z', '2027-01-02T22:00:00Z', '2027-01-03T08:30:00Z'];
  const trips = dates.map((date, index) => {
    const finishedAt = Date.parse(date) / 1000;
    return { ...sample, id: `test-${index}`, startedAt: finishedAt - 1200, finishedAt };
  });
  const stats = annualStats(trips, 2027);
  assert.equal(annualStats(trips, 2026).trips, 0);
  assert.equal(stats.trips, 4);
  assert.equal(stats.minutes, 80);
  assert.equal(stats.walkMeters, 1700);
  assert.equal(stats.activeDays, 3);
  assert.equal(stats.streak, 3);
  assert.equal(stats.early, 1);
  assert.equal(stats.late, 2);
  assert.deepEqual(stats.lines, [{ name: 'C', count: 4 }]);
  assert.equal(stats.tram, 4);
});
