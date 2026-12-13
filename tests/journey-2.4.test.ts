import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { scan, scanArrival, type Journey, type Place, type Ride } from '../src/data/journey';
import type { Connection, StopVisit } from '../src/data/network';
import { outingPlaces, outings } from '../src/data/outings';
import type { FollowSession } from '../src/data/personal';
import { defaults, readPreferences, type TrafficRule } from '../src/data/preferences';
import type { Feed } from '../src/data/realtime';
import { localDeparture } from '../src/data/time';
import { trafficCandidates, trafficWindow } from '../src/data/traffic';
import { parseSharedTrip, sharedTripURL } from '../src/data/trip-share';
import { departureReminder, journeyDisruption, oneStopBefore } from '../src/data/trip-timing';
import { emptyWidget, widgetTimeline } from '../src/data/widget-departures';

const date = '20261204';
const now = localDeparture('2026-12-04', '07:00');
const from: Place = { lat: 47.47, lon: -.551, name: 'Départ', stop: 'a' };
const to: Place = { lat: 47.48, lon: -.54, name: 'Arrivée', stop: 'f' };

function connection(id: string, from: string, to: string, departure: number, arrival: number, seq = 1): Connection {
  return { trip: `${date}/${id}`, tripId: id, date, epoch: now, route: '01', headsign: 'Arrivée',
    from, to, seq, nextSeq: seq + 1, departure: now + departure, arrival: now + arrival,
    scheduledDeparture: now + departure, scheduledArrival: now + arrival,
    board: true, alight: true, live: false, vehicleAccess: 1, fromAccess: 1, toAccess: 1 };
}

test('la recherche à rebours garde la dernière correspondance faisable et la limite de marche', () => {
  const routes = [connection('direct', 'a', 'f', 300, 900),
    connection('train', 'a', 'b', 600, 750), connection('train', 'b', 'c', 760, 850, 2),
    connection('raté', 'd', 'f', 960, 1000), connection('bus', 'd', 'f', 1000, 1100),
    connection('tard', 'a', 'f', 1050, 1210)].sort((a, b) => a.departure - b.departure);
  const links = [{ src: 'c', dst: 'd', meters: 100 }];
  const entrances = [{ id: 'a', meters: 0 }];
  const exits = [{ id: 'f', meters: 0 }];
  const query = (maxWalkMeters: number, first = now) => scanArrival(routes, entrances, exits,
    links, from, to, now + 1200, first, new Map(), undefined, false, { maxWalkMeters, lastReturn: true });
  const result = query(150);
  assert.equal(result[0].departure, now + 600);
  assert.equal(result[0].arrival, now + 1100);
  assert.deepEqual(result[0].legs.map((leg) => leg.kind === 'ride' ? leg.tripId : leg.meters), ['train', 100, 'bus']);
  assert.deepEqual(result[0].legs.filter((leg): leg is Ride => leg.kind === 'ride').map((leg) =>
    [leg.boardStop, leg.alightStop, leg.scheduledDeparture - now, leg.scheduledArrival! - now]), [['a', 'c', 600, 850], ['d', 'f', 1000, 1100]]);
  assert.equal(query(90)[0].departure, now + 300);
  assert.deepEqual(query(150, now + 601), []);
});

function ride(id: string, departure: number, arrival: number): Ride {
  return { ...connection(id, 'a', 'f', departure, arrival), kind: 'ride', boardStop: 'a', alightStop: 'f',
    boardSeq: 1, alightSeq: 2, boardAccess: 1, alightAccess: 1 };
}
const plan: Journey = {
  departure: now + 240, arrival: now + 1200, boardings: 2,
  legs: [{ kind: 'walk', departure: now + 240, arrival: now + 540, from: 'Maison', to: 'Gare', meters: 375 },
    ride('a', 540, 780), ride('b', 870, 1200)],
};
const feed = (entities: Feed['entity']): Feed => ({ header: { timestamp: now }, receivedAt: now, entity: entities });

test('une prévision décale le rappel et une correspondance devenue impossible déclenche le plan B', () => {
  const delayed = feed([{ id: 'a', tripUpdate: { trip: { tripId: 'a', startDate: date }, delay: 120 } }]);
  assert.equal(departureReminder(plan, 3, undefined, now).leaveAt, now + 60);
  assert.equal(departureReminder(plan, 3, delayed, now).leaveAt, now + 180);
  const session: FollowSession = { id: 'test', revision: 1, startedAt: now, journey: plan, routeNames: [],
    index: 2, walkInstruction: 0, platformReady: false, liveMode: 'off' };
  assert.equal(journeyDisruption(session, undefined, now), undefined);
  assert.match(journeyDisruption(session, delayed, now)!, /correspondance/);
  const cancelled = feed([{ id: 'a', tripUpdate: { trip: { tripId: 'a', startDate: date, scheduleRelationship: 3 } } }]);
  assert.equal(departureReminder(plan, 3, cancelled, now).skipped, true);
  assert.match(journeyDisruption({ ...session, index: 1 }, cancelled, now)!, /supprimé/);
});

test('le rappel de descente ignore les arrêts sautés et se déclenche avant la descente', () => {
  const visits = [1, 2, 3, 4].map((seq): StopVisit => ({
    ...from, id: String(seq), code: null, wheelchair: 1, seq, arrival: now, departure: now, skipped: seq === 3,
  }));
  assert.equal(oneStopBefore(visits, 0, 4), false);
  assert.equal(oneStopBefore(visits, 1, 4), true);
  assert.equal(oneStopBefore(visits, 3, 4), false);
});

test('les filtres trafic lient la direction à la course et suivent les créneaux nocturnes', () => {
  const rule: TrafficRule = { route: '09', direction: 'Écouflant', days: [5], from: '22:00', to: '03:00' };
  assert.ok(trafficWindow(rule, localDeparture('2026-12-05', '02:59')));
  assert.equal(trafficWindow(rule, localDeparture('2026-12-05', '03:00')), false);
  assert.equal(trafficWindow(rule, localDeparture('2026-12-05', '22:30')), false);
  const daytime = { ...rule, from: '06:00', to: '09:00' };
  const notices = feed([
    { id: 'opposite', alert: { informedEntity: [{ routeId: '09', trip: { directionId: 1 } }] } },
    { id: 'line', alert: { informedEntity: [{ routeId: '09' }] } },
    { id: 'wrong', alert: { informedEntity: [{ routeId: '02' }] } },
    { id: 'stop', alert: { informedEntity: [{ stopId: 'C' }] } },
  ]);
  const prefs = { ...defaults, traffic: 'custom' as const, trafficRules: [daytime] };
  assert.deepEqual(readPreferences(JSON.stringify(prefs)), prefs);
  const address = { route: '09', directions: new Set([0]), stops: new Set(['C']), trips: new Set(['id']) };
  assert.deepEqual(trafficCandidates(notices, prefs, now, new Map([[daytime, address]])).map(({ id }) => id), ['line', 'stop']);
});

test('un lien transporte les étapes choisies et le widget retire les départs passés', () => {
  const url = new URL(sharedTripURL(plan, from, to, new Map()));
  const raw = decodeURIComponent(url.hash.slice(1));
  assert.equal(url.pathname, '/trajet');
  assert.equal(parseSharedTrip(raw)?.legs[0].mode, 'À pied');
  assert.equal(parseSharedTrip(raw.replace('"v":1', '"v":2')), undefined);
  assert.equal(parseSharedTrip(raw.replace('"lat":47.47', '"lat":147')), undefined);
  const rows = [5, 15].map((minutes) => ({ at: now + minutes * 60, time: '07:45', line: 'A', destination: 'Avrillé', live: true }));
  const timeline = widgetTimeline({ ...emptyWidget, rows, liveUntil: now + 90 }, now);
  assert.equal(timeline[0].props.rows.length, 2);
  assert.equal(timeline[1].props.rows[0].live, false);
  assert.equal(timeline[2].props.rows.length, 1);
  assert.equal(timeline.at(-1)?.props.rows.length, 0);
});

test('les balades couvrent les trois thèmes et toutes les étapes sont dans le catalogue', () => {
  assert.deepEqual(new Set(outings.map((item) => item.theme)), new Set(['Nature', 'Patrimoine', 'Street art']));
  assert.ok(outings.every((item) => item.stops.length >= 2 && outingPlaces(item).length === item.stops.length));
  assert.ok(new Set(outings.flatMap((item) => outingPlaces(item).map(({ commune }) => commune))).size >= 6);
});

test('les priorités conservent une alternative proche, même avec le même nombre de montées', () => {
  const links = [{ id: 'a', meters: 0 }, { id: 'b', meters: 400 }, { id: 'c', meters: 100 }];
  const timetable = [connection('express', 'b', 'f', 360, 500), connection('équilibre', 'c', 'f', 420, 600),
    connection('voisin', 'a', 'f', 800, 1100)];
  for (const [priority, expected] of [['balanced', 600], ['fastest', 500], ['walking', 1100]] as const) {
    const options = scan(timetable, links, [{ id: 'f', meters: 0 }], [], from, to, now, new Map(), undefined, false, { priority });
    assert.equal(options.length, 3);
    assert.equal(options[0].arrival, now + expected);
    assert.equal(options[0].walking?.priority, priority);
  }
});

test('la marge et le mode sans changement écartent les correspondances incompatibles dans les deux sens', () => {
  const timetable = [connection('bus', 'a', 'b', 60, 120), connection('tram', 'b', 'f', 200, 300)];
  const links = [{ id: 'a', meters: 0 }], exits = [{ id: 'f', meters: 0 }];
  for (const settings of [{}, { directOnly: true }, { transferSeconds: 180 }]) {
    const count = settings.directOnly || settings.transferSeconds ? 0 : 1;
    assert.equal(scan(timetable, links, exits, [], from, to, now, new Map(), undefined, false, settings).length, count);
    assert.equal(scanArrival(timetable, links, exits, [], from, to, now + 600, now, new Map(), undefined, false, settings).length, count);
  }
});

test('le dernier départ reste prioritaire et respecte la marche avant la montée', () => {
  const timetable = [connection('loin', 'b', 'f', 500, 700), connection('proche', 'a', 'f', 800, 940)];
  const options = scanArrival(timetable, [{ id: 'a', meters: 200 }, { id: 'b', meters: 0 }], [{ id: 'f', meters: 0 }],
    [], from, to, now + 1200, now, new Map(), undefined, false, { priority: 'walking', lastReturn: true });
  assert.equal(options[0].departure, now + 640);
});

test('un aller-retour sur la même ligne ne remplace pas un court accès au quai opposé', () => {
  const timetable = [connection('sens1', 'a', 'x', 30, 200), connection('direct', 'b', 'f', 150, 500),
    connection('sens2', 'x', 'f', 300, 600)];
  const result = scan(timetable, [{ id: 'a', meters: 0 }, { id: 'b', meters: 80 }], [{ id: 'f', meters: 0 }],
    [], from, to, now, new Map());
  assert.deepEqual(result.map((option) => option.boardings), [1]);
});
