import { strict as assert } from 'node:assert';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { Root } from 'protobufjs/light';
import { category, records, seconds, type SqlValue } from '../src/data/gtfs';
import { discoveries, discoveryPlaces } from '../src/data/discovery';
import { departureDestination } from '../src/data/destination';
import { lineItineraries } from '../src/data/itineraries';
import { planJourney, scan, type Place } from '../src/data/journey';
import { lineNetwork, tramNetwork, visibleStations } from '../src/data/network-map';
import { journeyMap } from '../src/data/journey-map';
import { boardActivity, boardDirections, type LiveBoard } from '../src/data/live-board';
import { connections, departures, getStop, isRail, lineTitle, matchingLines, metadata, platformServices, routes, searchStops, type Connection, type Reader } from '../src/data/network';
import { decodeFeed, getNotices, isFresh, liveVehicles, noticeState, predictions } from '../src/data/realtime';
import descriptor from '../src/data/gtfs-realtime-schema.json';
import { clock, localDeparture, parisDate, serviceDays } from '../src/data/time';
import { cityBackdropFeatures, stationFeatures, stationFrame } from '../src/data/station-plan';
import { favoritePlatforms } from '../src/data/traffic';
import { badgeColors, contrast, nightColors, routeTone } from '../src/ui/palette';

const feedType = Root.fromJSON(descriptor).lookupType('transit_realtime.FeedMessage');

function reader(db: DatabaseSync): Reader {
  return {
    all: async (sql: string, values: SqlValue[] = []) => db.prepare(sql).all(...values) as never[],
    first: async (sql: string, values: SqlValue[] = []) => (db.prepare(sql).get(...values) ?? null) as never,
  };
}

test('CSV GTFS, horaires étendus et classement officiel', () => {
  assert.deepEqual([...records('\uFEFFid,name\r\nA,"Un ""nom"", avec\n retour"\r\n')], [{ id: 'A', name: 'Un "nom", avec\n retour' }]);
  assert.equal(seconds('24:37:30'), 88650);
  assert.throws(() => seconds('24:67:30'));
  assert.equal(category('A', 0), 'Tramway');
  assert.equal(category('4', 3), 'Lignes majeures');
  assert.equal(category('5a', 3), 'Lignes de proximité');
  assert.equal(category('12', 3), 'Lignes de proximité');
  assert.equal(category('E25', 3), 'Lignes express');
  assert.equal(category('42', 3), 'Lignes suburbaines');
  assert.equal(category('N2', 3), 'Lignes de nuit');
  assert.equal(category('101', 3), 'Lignes scolaires');
  assert.equal(category('301', 3), 'Lignes scolaires');
  assert.equal(category('SCO', 3), 'Lignes spéciales');
});

test('les pictogrammes conservent les textes blancs en ville et les couleurs Irigo sur fond blanc', () => {
  for (const [name, shade] of [['A', 'E40327'], ['3', 'F18800'], ['4', '009FE1'], ['9', 'E94F36'], ['E21', '94C11F']]) {
    assert.deepEqual(badgeColors(name, shade, '000000', true), { backgroundColor: `#${shade}`, color: '#FFFFFF' });
  }
  for (const name of ['5a', '5b']) {
    assert.deepEqual(badgeColors(name, 'FFDD00', 'FFFFFF'), { backgroundColor: '#FFDD00', color: '#0D1537' });
  }
  assert.deepEqual(badgeColors('30', 'E6007E', 'FFFFFF'), { backgroundColor: '#FFFFFF', color: '#E6007E', outline: '#E6007E' });
  assert.deepEqual(badgeColors('101', '484F54', 'FFFFFF'), { backgroundColor: '#FFFFFF', color: '#484F54', outline: '#484F54' });
});

test('les noms courts des lignes Irigo sont affichés et recherchables avec le préfixe Ligne', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  const rail = new DatabaseSync('assets/ter.db', { readOnly: true });
  try {
    const db = reader(transit);
    db.rail = { reader: reader(rail), info: await metadata(reader(rail)) };
    const lines = await routes(db);
    for (const [id, shortName] of [['A', 'A'], ['04', '4'], ['23', 'E23'], ['05a', '5a'], ['05b', '5b']]) {
      const line = lines.find((line) => line.id === id);
      assert.equal(lineTitle(line), `Ligne ${shortName}`);
      assert.equal(matchingLines(lines, `  ligne  ${shortName.toLowerCase()}  `)[0]?.id, id);
    }
    assert.ok(matchingLines(lines, 'Beaucouzé').some(({ id }) => id === '04'));
    const trains = lines.filter(({ mode }) => mode === 2);
    assert.ok(trains.length > 1);
    assert.deepEqual(trains.map((line) => lineTitle(line)), trains.map((line) => line.label || line.name));
  } finally { transit.close(); rail.close(); }
});

test('la date de service reste celle de la veille après minuit et respecte le changement d’heure', () => {
  const request = localDeparture('2026-12-04', '00:20');
  const days = serviceDays(request, request + 3600, seconds('24:37:30'));
  assert.equal(days[0].date, '20261203');
  assert.equal(clock(days[0].epoch + seconds('24:37:30')), '00:37');
  const winter = localDeparture('2026-10-25', '12:00');
  const [day] = serviceDays(winter, winter, 86_399);
  assert.equal(day.epoch + 43_200, winter);
  assert.throws(() => localDeparture('2026-10-25', '02:30'));
});

test('décode protobuf, ignore un flux ancien et distingue retards, arrêts sautés et annulations', () => {
  const now = 1796300000;
  const bytes = feedType.encode(feedType.fromObject({
    header: { gtfsRealtimeVersion: '2.0', timestamp: now },
    entity: [
      { id: 'live', tripUpdate: { trip: { tripId: 'trip', startDate: '20261203' }, stopTimeUpdate: [
        { stopSequence: 4, stopId: 'A', departure: { delay: 120 } },
        { stopSequence: 5, stopId: 'B', scheduleRelationship: 1 },
      ] } },
      { id: 'cancel', tripUpdate: { trip: { tripId: 'cancelled', startDate: '20261203', scheduleRelationship: 3 } } },
      { id: 'work', alert: { cause: 10, activePeriod: [{ start: now + 30, end: now + 100 }],
        informedEntity: [{ routeId: '01', stopId: 'A' }], headerText: { translation: [{ text: 'Travaux', language: 'fr' }] } } },
    ],
  })).finish();
  const data = decodeFeed(bytes, now);
  const predict = predictions(data, now + 10);
  assert.equal(predict('trip', '20261203', 4, 'A', now + 50, 'departure').time, now + 170);
  assert.equal(predict('trip', '20261203', 5, 'B', now + 100, 'departure').skipped, true);
  assert.equal(predict('cancelled', '20261203', 2, 'C', now + 100, 'departure').skipped, true);
  assert.equal(predict('trip', '20261204', 4, 'A', now + 50, 'departure').live, false);
  assert.equal(isFresh(data, 'trip', now + 91), false);
  const [notice] = getNotices(data);
  assert.equal(notice.category, 'Travaux');
  assert.deepEqual(notice.routes, ['01']);
  assert.deepEqual(notice.stops, ['A']);
  assert.equal(noticeState(notice, now), 'upcoming');
  assert.equal(noticeState(notice, now + 50), 'active');
  assert.equal(noticeState(notice, now + 101), 'ended');
});

test('le calcul propose une correspondance plus rapide et recommande le direct pour un petit gain', () => {
  const from: Place = { stop: 'A', name: 'A', lat: 47.47, lon: -.55 };
  const to: Place = { stop: 'E', name: 'E', lat: 47.48, lon: -.54 };
  const row = (trip: string, seq: number, a: string, b: string, d: number, t: number, board = true): Connection =>
    ({ trip, tripId: trip, date: '20261203', epoch: 0, route: trip, headsign: 'E', from: a, to: b, seq, nextSeq: seq + 1,
      departure: d, scheduledDeparture: d, arrival: t, board, alight: true, live: false, vehicleAccess: 1, fromAccess: 1, toAccess: 1 });
  const options = (directArrival: number) => scan(
    [row('direct', 1, 'A', 'B', 100, 160), row('direct', 2, 'B', 'E', 170, directArrival, false), row('rapide', 1, 'C', 'E', 270, 350)],
    [{ id: 'A', meters: 0 }], [{ id: 'E', meters: 0 }], [{ src: 'B', dst: 'C', meters: 30 }],
    from, to, 80, new Map(['A', 'B', 'C', 'E'].map((id) => [id, id])),
  );
  const result = options(490);
  assert.deepEqual(result.map((option) => [option.arrival, option.boardings]), [[490, 1], [350, 2]]);
  assert.equal(result[0].legs.length, 1);
  assert.deepEqual(result[1].legs.map((leg) => leg.kind), ['ride', 'walk', 'ride']);
  assert.deepEqual(options(345).map((option) => option.boardings), [1]);
  assert.equal(options(710)[0].boardings, 2);
});

test('le calcul peut rejoindre le même tram à l’arrêt proche et conserve une solution en mode fauteuil', () => {
  const from: Place = { name: 'Départ', lat: 47.47, lon: -.55 };
  const to: Place = { stop: 'arrivee', name: 'Arrivée', lat: 47.48, lon: -.54 };
  const segment = (seq: number, from: string, to: string, departure: number, arrival: number, fromAccess: number): Connection => ({
    trip: 'A01', tripId: 'A01', date: '20261204', epoch: 0, route: 'A', headsign: 'Terminus',
    from, to, seq, nextSeq: seq + 1, departure, scheduledDeparture: departure, arrival,
    board: true, alight: true, live: false, vehicleAccess: 1, fromAccess, toAccess: 1,
  });
  const timetable = [segment(1, 'loin', 'proche', 600, 660, 1), segment(2, 'proche', 'arrivee', 680, 900, 2)];
  const entrances = [{ id: 'loin', meters: 550 }, { id: 'proche', meters: 50 }];
  const options = (wheelchair = false) => scan(timetable, entrances, [{ id: 'arrivee', meters: 0 }], [], from, to, 0,
    new Map(), undefined, wheelchair);
  const [direct] = options();
  assert.equal(direct.arrival, 900);
  assert.equal(direct.boardings, 1);
  assert.equal(direct.legs[0].kind === 'walk' && direct.legs[0].meters, 50);
  assert.equal(direct.legs[1].kind === 'ride' && direct.legs[1].boardStop, 'proche');
  const accessible = options(true)[0].legs[1];
  assert.equal(accessible.kind === 'ride' && accessible.boardStop, 'loin');
});

test('les calendriers appliquent les exceptions et le quai réapparaît le jour civil suivant', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE stops(id, name);
    CREATE TABLE trips(id, route, headsign, service, direction);
    CREATE TABLE times(trip, seq, stop, departure, pickup);
    CREATE TABLE dates(date, service, active);
    CREATE TABLE calendar(service, start, end, days);
    INSERT INTO stops VALUES ('A','Départ'),('B','Terminus');
    INSERT INTO trips VALUES ('night','N1','Terminus','added',0),('regular','N1','Terminus','cancelled',0);
    INSERT INTO dates VALUES ('20261203','added',1),('20261203','cancelled',0);
    INSERT INTO calendar VALUES ('cancelled','20261203','20261208','1111111');
    INSERT INTO times VALUES ('night',1,'A',87750,0),('night',2,'B',88000,0),
      ('regular',1,'A',87750,0),('regular',2,'B',88000,0);
  `);
  try {
    const data = { start: '20261203', end: '20261208', importedAt: '', etag: '', maxTime: '88000' };
    const next = await departures(reader(db), data, ['A'], localDeparture('2026-12-04','00:15'));
    assert.equal(next.length, 1);
    assert.equal(next[0].trip, 'night');
    assert.equal(clock(next[0].time), '00:22');
  } finally { db.close(); }
});

test('les bases embarquées donnent des départs et un itinéraire sur le réseau réel', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  const graph = new DatabaseSync('assets/walking.db', { readOnly: true });
  try {
    const db = reader(transit);
    const info = await metadata(db);
    const date = `${info.start.slice(0, 4)}-${info.start.slice(4, 6)}-${info.start.slice(6, 8)}`;
    const time = localDeparture(date, '12:15');
    const allRoutes = await routes(db);
    assert.deepEqual(allRoutes.filter((r) => r.mode === 0).map((r) => r.name), ['A', 'B', 'C']);
    assert.equal(allRoutes.find((r) => r.id === '101')?.category, 'Lignes scolaires');
    for (const route of allRoutes) {
      const day = routeTone(route.color);
      const night = routeTone(route.color, true);
      assert.ok(contrast(day.fill, day.ink) >= 4.5 && contrast(day.soft, '#150B24') >= 4.5 && contrast(night.soft, '#FFF8EC') >= 4.5);
    }
    assert.equal(new Set(allRoutes.filter((r) => r.mode === 0).map((r) => routeTone(r.color).fill)).size, 3);
    assert.deepEqual(badgeColors('A', 'E30613', 'FFFFFF'), { backgroundColor: '#E40327', color: '#FFFFFF' });
    const city = await cityBackdropFeatures(reader(graph));
    assert.ok(city.some((feature) => feature.kind === 'water' && feature.name?.includes('Maine')));
    assert.ok(city.some((feature) => feature.kind === 'avenue' && feature.name?.includes('Maréchal Foch')));
    const foch = await platformServices(db, ['1FMBL', '2FMBL']);
    assert.ok(foch.some((service) => service.stop === '1FMBL' && service.route === 'C' && service.terminus === 'Roseraie'));
    assert.ok(foch.some((service) => service.stop === '2FMBL' && service.route === 'C' && service.terminus === 'Belle-Beille Campus'));
    assert.ok((await favoritePlatforms(db, ['1FMBL'])).includes('2FMBL'));
    const destinations = await discoveries(db);
    assert.equal(destinations.length, discoveryPlaces.length);
    assert.equal(new Set(destinations.map(({ place }) => place.commune)).size, 29);
    assert.ok(destinations.every(({ stop }) => stop.distance <= 1500));
    const filtered = await departures(db, info, ['1FMBL', '2FMBL'], time, undefined, undefined, 5, 24, time, 'Roseraie');
    assert.ok(filtered.length && filtered.every((item) => item.headsign === 'Roseraie' && item.stop === '1FMBL'));
    const board: LiveBoard = {
      id: 'a'.repeat(32), title: 'Retour', time: '12:15', days: [1, 2, 3, 4, 5, 6, 7], duration: 60, enabled: true, updatedAt: time,
      lines: [{ route: 'C', name: 'C', stops: ['1FMBL', '2FMBL'], stopName: 'Foch–Maison Bleue', direction: 'Roseraie' }],
    };
    const card = await boardActivity(db, info, board, { key: 'test', boardId: board.id, title: board.title, startsAt: time, endsAt: time + 3600 }, time);
    const expected = filtered.filter((item) => item.route === 'C');
    assert.ok(card.rows[0].departures.length > 0);
    assert.equal(card.rows[0].departures[0].time, expected[0].time);
    assert.ok(card.rows[0].departures.every((item) => !item.live));
    const start = (await searchStops(db, 'Ralliement')).find((stop) => stop.id === '1RALL')!;
    const end = (await searchStops(db, 'Belle-Beille Campus')).find((stop) => stop.id === '1BBCA')!;
    assert.ok(start && end);
    const ralliement = await stationFeatures(reader(graph), stationFrame(start));
    assert.ok(ralliement.some((feature) => feature.kind === 'building' && feature.area && feature.points.length > 3));
    assert.ok(ralliement.some((feature) => feature.kind === 'rail' && feature.points.length > 1));
    assert.ok(ralliement.some((feature) => feature.kind === 'crossing'));
    assert.ok(ralliement.find((feature) => feature.kind === 'crossing')?.points.every(
      (point) => Math.abs(point.lat - start.lat) < .003 && Math.abs(point.lon - start.lon) < .003,
    ));
    const next = await departures(db, info, [start.id, '2RALL'], time, undefined, 'C');
    assert.ok(next.length > 0);
    const result = await planJourney(db, reader(graph), info, { ...start, stop: start.id }, { ...end, stop: end.id }, time, time);
    assert.ok(result[0]?.arrival > time);
    assert.ok(result.some((option) => option.legs.some((leg) => leg.kind === 'ride')));
    const option = result.find((item) => item.legs.some((leg) => leg.kind === 'ride'))!;
    const trace = await journeyMap(db, reader(graph), option, start, end);
    assert.equal(trace.length, option.legs.length);
    assert.ok(trace.some((leg) => leg.route && leg.path.length > 2 && !leg.approximate));
    const offline = await planJourney(db, reader(graph), info,
      { name: 'Quai de la Savatte', lat: 47.47267, lon: -.55801 },
      { name: 'Quai Ligny', lat: 47.47069, lon: -.55683 }, time, time);
    assert.ok(offline.some((option) => option.legs.some((leg) => leg.kind === 'walk' && (leg.trace?.length ?? 0) > 5)));
  } finally { transit.close(); graph.close(); }
});

test('la 5a et la 5b ont des itinéraires et départs distincts, y compris dans les tableaux existants', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  try {
    const db = reader(transit);
    const info = await metadata(db);
    const start = parisDate(localDeparture(info.start.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3'), '12:00'));
    const weekday = start.dayOfWeek > 5 ? start.add({ days: 8 - start.dayOfWeek }) : start;
    const now = localDeparture(weekday.toString(), '08:00');
    const ids = ['05a', '05b'];
    const lines = (await routes(db)).filter(({ id }) => id.startsWith('05'));
    assert.deepEqual(lines.map(({ id, name }) => [id, name]), [['05a', '5a'], ['05b', '5b']]);
    const parts = await Promise.all(ids.map((id) => lineItineraries(db, id)));
    const tripIds = parts.map((items) => new Set(items.flatMap(({ tripIds }) => [...tripIds])));
    assert.ok(tripIds.every((set) => set.size > 0) && [...tripIds[0]].every((id) => !tripIds[1].has(id)));
    const orders = parts.map((items) => items[0].patterns[0].stops.map(({ name }) => name)
      .filter((name) => name === 'Europe' || name === 'Le Quai'));
    assert.deepEqual(orders, [['Europe', 'Le Quai'], ['Le Quai', 'Europe']]);

    const aqua = (await searchStops(db, 'AquaVita')).filter((stop) => stop.name === 'AquaVita').map(({ id }) => id);
    const services = await platformServices(db, aqua);
    assert.deepEqual(boardDirections(services).filter((choice) => ids.includes(choice.route)).map(({ route, direction }) =>
      [route, direction]).sort(), [['05a', 'AquaVita · Sens A'], ['05b', 'AquaVita · Sens B']]);
    const schedules = await Promise.all(ids.map((id) => departures(db, info, aqua, now, undefined, id, 4, 12)));
    assert.ok(schedules.every((list, i) => list.length && list.every(({ route, trip }) => route === ids[i] && tripIds[i].has(trip))));
    const allFive = await departures(db, info, aqua, now, undefined, '05', 4, 40);
    assert.deepEqual([...new Set(allFive.map(({ route }) => route))].sort(), ids);
    const timetable = await connections(db, info, now, now + 3600, undefined, now);
    assert.deepEqual([...new Set(timetable.filter(({ route }) => route.startsWith('05')).map(({ route }) => route))].sort(), ids);

    const legacy: LiveBoard = {
      id: 'a'.repeat(32), title: 'AquaVita', time: '08:00', days: [1, 2, 3, 4, 5], duration: 60, enabled: true, updatedAt: now,
      lines: [{ route: '05', name: '5', stops: aqua, stopName: 'AquaVita', direction: 'Sens B : 5B Aquavita' }],
    };
    const board = await boardActivity(db, info, legacy, { key: 'test', boardId: legacy.id, title: legacy.title,
      startsAt: now, endsAt: now + 3600 }, now);
    assert.equal(board.rows[0].line, '5b');
    assert.ok(board.rows[0].departures.length && board.rows[0].departures.every(({ trip }) => tripIds[1].has(trip)));
    const vehicles = { header: { timestamp: now }, receivedAt: now, entity: schedules.map((list, index) => ({
      id: String(index),
      vehicle: { trip: { routeId: '05', tripId: list[0].trip }, position: { latitude: 47.487, longitude: -.564 } },
    })) };
    assert.deepEqual(liveVehicles(vehicles, now, '05b', tripIds[1]).map(({ id, route }) => [id, route]), [['1', '05b']]);
  } finally { transit.close(); }
});

test('les passages de la 9 restent sur leur direction et les branches gardent leurs propres départs', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  try {
    const db = reader(transit);
    const info = await metadata(db);
    const day = parisDate(localDeparture(`${info.start.slice(0, 4)}-${info.start.slice(4, 6)}-${info.start.slice(6, 8)}`, '12:00'));
    const weekday = day.dayOfWeek > 5 ? day.add({ days: 8 - day.dayOfWeek }) : day;
    const time = localDeparture(weekday.toString(), '00:00');
    const line9 = await lineItineraries(db, '09');
    assert.equal(line9.length, 2);
    assert.equal(line9[0].label, 'Écouflant Éventard');
    assert.ok(line9[0].stops.some(({ name }) => name === 'Hippodrome'));
    for (const direction of line9) {
      const items = await departures(db, info, [direction.stops[0].id], time, undefined, '09', 24, 200, time, undefined,
        (departure) => direction.tripIds.has(departure.trip));
      const hints = items.map(({ headsign, via }) => departureDestination(headsign, via));
      assert.deepEqual(new Set(hints.map(({ name }) => name)), new Set([direction.label]));
      assert.deepEqual(new Set(hints.map(({ via }) => via)), new Set([undefined, 'Hippodrome', 'ZI']));
    }

    const start = localDeparture(weekday.toString(), '06:00');
    const oldBoard: LiveBoard = {
      id: 'b'.repeat(32), title: 'Aller', time: '06:00', days: [1, 2, 3, 4, 5], duration: 120, enabled: true, updatedAt: start,
      lines: [{ route: '09', name: '9', stops: [line9[0].stops[0].id], stopName: line9[0].stops[0].name, direction: 'ÉCOUFLANT Éventard via ZI' }],
    };
    const board = await boardActivity(db, info, oldBoard, {
      key: 'aller', boardId: oldBoard.id, title: oldBoard.title, startsAt: start, endsAt: start + 7200,
    }, start);
    assert.equal(board.rows[0].direction, 'Écouflant Éventard');
    assert.deepEqual(new Set(board.rows[0].departures.map(({ via }) => via)), new Set([undefined, 'Hippodrome', 'ZI']));

    const branches = await lineItineraries(db, '08');
    assert.equal(branches.length, 4);
    assert.ok(branches.some(({ label }) => label === 'Sorges'));
    const towardsMoulin = branches.find(({ label }) => label.includes('Moulin-Marcille'))!;
    const stop = towardsMoulin.stops[0].id;
    const unfiltered = await departures(db, info, [stop], time, undefined, '08', 24, 200);
    assert.ok(unfiltered.some(({ headsign }) => headsign === 'SORGES'));
    const filtered = await departures(db, info, [stop], time, undefined, '08', 24, 200, time, undefined,
      (item) => towardsMoulin.tripIds.has(item.trip));
    assert.ok(filtered.length && filtered.every(({ headsign }) => headsign !== 'SORGES'));
    for (const id of ['10', '11']) assert.ok((await lineItineraries(db, id)).length >= 4);
  } finally { transit.close(); }
});

test('le calcul combine un TER officiel et le réseau Irigo, avec une correspondance piétonne en gare', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  const rail = new DatabaseSync('assets/ter.db', { readOnly: true });
  const graph = new DatabaseSync('assets/walking.db', { readOnly: true });
  try {
    const db = reader(transit);
    const info = await metadata(db);
    const railReader = reader(rail);
    db.rail = { reader: railReader, info: await metadata(railReader) };
    const from = (await getStop(db, 'ter:StopPoint:OCETrain TER-87484329'))!;
    const to = (await getStop(db, '1MONP'))!;
    assert.ok(from && to);
    // A weekday can have no train service. Select the fixture directly from
    // the SNCF calendar, independently of the planner and departures under test.
    const service = rail.prepare(`SELECT d.date FROM dates d
      JOIN trips t ON t.service = d.service
      JOIN times a ON a.trip = t.id
      JOIN times b ON b.trip = t.id AND b.seq > a.seq
      WHERE d.active = 1 AND d.date BETWEEN ? AND ?
        AND a.stop = ? AND b.stop = 'ter:StopPoint:OCETrain TER-87484006'
        AND a.departure >= 7 * 3600 AND b.arrival <= 8 * 3600
        AND strftime('%w', substr(d.date,1,4)||'-'||substr(d.date,5,2)||'-'||substr(d.date,7,2)) BETWEEN '1' AND '5'
      ORDER BY d.date LIMIT 1`).get(
      [info.start, db.rail.info.start].sort()[1], [info.end, db.rail.info.end].sort()[0], from.id,
    );
    assert.ok(service, 'Aucun TER matinal de Savennières à Angers dans les calendriers communs');
    const day = String(service.date).replace(/^(....)(..)(..)$/, '$1-$2-$3');
    const now = localDeparture(day, '07:00');
    const deadline = now + 2 * 3600;
    const proposed = await planJourney(db, reader(graph), info, { ...from, stop: from.id }, { ...to, stop: to.id }, now, now,
      undefined, false, { maxWalkMeters: 900, arriveBy: deadline });
    const combined = proposed.find(({ legs }) => legs.some((leg) => leg.kind === 'ride' && isRail(leg.route)) &&
      legs.some((leg) => leg.kind === 'ride' && !isRail(leg.route)));
    assert.ok(combined);
    assert.ok(combined.arrival <= deadline);
    assert.ok(combined.legs.some((leg) => leg.kind === 'walk' && leg.fromStop && isRail(leg.fromStop) && leg.meters > 0));
    const trains = await departures(db, info, [from.id], now, undefined, undefined, 6);
    assert.ok(trains.length && trains.every((train) => isRail(train.route) && !train.live && typeof train.date === 'string'));
  } finally { transit.close(); rail.close(); graph.close(); }
});

test('le fond de carte ne montre que les stations des tracés visibles, avec un seul repère par station', async () => {
  const transit = new DatabaseSync('assets/transit.db', { readOnly: true });
  try {
    const db = reader(transit);
    const lines = await routes(db);
    const tram = await tramNetwork(db, lines);
    assert.deepEqual(tram.routes.map(route => route.id), ['A', 'B', 'C']);
    assert.equal(tram.stops.filter(stop => stop.name === 'Ralliement').length, 1);
    const tramIds = new Set((await db.all<{ id: string }>(`
      SELECT DISTINCT x.stop AS id FROM times x JOIN trips t ON t.id = x.trip JOIN routes r ON r.id = t.route
      WHERE r.mode = 0`)).map(row => row.id));
    assert.ok(tram.stops.every(stop => tramIds.has(stop.id)));

    const nine = lines.find(line => line.id === '09')!;
    const ways = await lineItineraries(db, nine.id);
    const both = await lineNetwork(db, nine, ways);
    const branch = both.stops.find(stop => stop.name === 'Hippodrome');
    assert.ok(branch);
    assert.ok(!tram.stops.some(stop => stop.id === branch.id));
    assert.ok(both.routes.every(route => route.path.length > 1));
    for (const way of ways) {
      const direction = await lineNetwork(db, nine, [way]);
      const ids = new Set(way.stops.map(stop => stop.id));
      assert.ok(direction.stops.length && direction.stops.every(stop => ids.has(stop.id)));
      assert.ok(direction.routes.length >= 1);
    }
    assert.deepEqual(visibleStations(both.stops, false), []);
    assert.deepEqual(visibleStations(tram.stops, false, branch), [branch]);
    assert.equal(visibleStations(both.stops, true, branch).filter(stop => stop.id === branch.id).length, 1);
  } finally { transit.close(); }
});

test('la palette nuit conserve un contraste de texte au moins égal à 4,5', () => {
  const c = nightColors;
  for (const background of [c.surface, c.sunken, c.bg]) {
    for (const foreground of [c.ink, c.primary, c.muted, c.live]) {
      assert.ok(contrast(foreground, background) >= 4.5, `${foreground} sur ${background}`);
    }
  }
  for (const [foreground, background] of [[c.actionInk, c.action], [c.alert, c.alertBg], [c.live, c.liveBg]]) {
    assert.ok(contrast(foreground, background) >= 4.5);
  }
});
