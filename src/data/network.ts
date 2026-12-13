import { category, normalize, type SqlValue } from './gtfs';
import { lineFive, lineFiveDirection, lineFiveDirections, timetableLine } from './line-five';
import { compactDate, parisDate, serviceDays } from './time';
import { predictions, type Feed } from './realtime';

export type Point = { lat: number; lon: number };
export type Stop = Point & { id: string; code: string | null; name: string; wheelchair: number };
export type Route = {
  id: string; name: string; label: string; mode: number; color: string | null; textColor: string | null; category: string;
};
export type Reader = {
  all<T>(sql: string, values?: SqlValue[]): Promise<T[]>;
  first<T>(sql: string, values?: SqlValue[]): Promise<T | null>;
  rail?: { reader: Reader; info: Metadata };
};
export type Metadata = { start: string; end: string; etag: string; importedAt: string; maxTime: string };
export const angers: Point = { lat: 47.4717, lon: -0.5516 };

const routeFields = 'id, name, label, mode, color, text_color AS textColor, category';
const stopFields = 'id, code, name, lat, lon, wheelchair';
export const isRail = (id: string) => id.startsWith('ter:');
export const timetableReader = (db: Reader, id: string) => isRail(id) ? db.rail?.reader ?? db : db;
const tripLine = `CASE WHEN t.route = '${lineFive}' THEN CASE t.direction
  ${lineFiveDirections.map(({ direction, id }) => `WHEN ${direction} THEN '${id}'`).join(' ')}
  ELSE t.route END ELSE t.route END`;
const terminalName = `coalesce(nullif(trim(t.headsign), ''), (
  SELECT s.name FROM times last JOIN stops s ON s.id = last.stop
  WHERE last.trip = t.id ORDER BY last.seq DESC LIMIT 1
))`;
// The line 9 feed omits the via from inbound headsigns. Those workings
// still include distinct stops at the Hippodrome and industrial park.
const lineNineVia = `(
  SELECT CASE WHEN v.name = 'Hippodrome' THEN 'Hippodrome' ELSE 'ZI' END
  FROM times p JOIN stops v ON v.id = p.stop WHERE p.trip = t.id
  AND v.name IN ('Hippodrome', 'Scania', 'Pomanjou', 'Bouzinac') ORDER BY p.seq LIMIT 1
)`;
const dayServices = `
  WITH active AS (
    SELECT service FROM calendar
    WHERE start <= ? AND end >= ? AND substr(days, ?, 1) = '1'
      AND NOT EXISTS (SELECT 1 FROM dates WHERE date = ? AND dates.service = calendar.service AND active = 0)
    UNION
    SELECT service FROM dates WHERE date = ? AND active = 1
  )
`;

export function meters(a: Point, b: Point) {
  return Math.hypot((a.lat - b.lat) * 111_195, (a.lon - b.lon) * 111_195 * Math.cos((a.lat + b.lat) * Math.PI / 360));
}

export async function metadata(db: Reader) {
  return Object.fromEntries((await db.all<{ key: string; value: string }>('SELECT key, value FROM metadata')).map((row) => [row.key, row.value])) as Metadata;
}

export const hasDate = (meta: Metadata, date: string) => date >= meta.start && date <= meta.end;

export async function routes(db: Reader) {
  const [irigo, rail] = await Promise.all([db.all<Route>(`SELECT ${routeFields} FROM routes`),
    db.rail?.reader.all<Route>(`SELECT ${routeFields} FROM routes`) ?? []]);
  const lines = [...irigo, ...rail];
  return lines.flatMap((line): Route[] => {
    const classified = { ...line, category: category(line.name, line.mode) };
    if (line.id !== lineFive) return [classified];
    return lineFiveDirections.map(({ id, name, label }) => ({ ...classified, id, name, label }));
  })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { numeric: true }));
}

export function lineTitle(line?: Route, fallback?: string) {
  if (line?.mode === 2) return line.label || line.name;
  if (!line && fallback && isRail(fallback)) return 'TER';
  const name = line?.name || lineFiveDirection(fallback)?.name || fallback;
  return name ? `Ligne ${name}` : 'Ligne';
}

export const searchTerm = (text: string) => normalize(text).replace(/[\s’'‐–—-]+/g, ' ').trim();

export function matchingLines(lines: Route[], query: string) {
  const term = searchTerm(query);
  if (!term) return lines;
  const exact: Route[] = [];
  const partial: Route[] = [];
  for (const line of lines) {
    const name = normalize(line.name);
    const title = `ligne ${name}`;
    if (term === name || term === title) exact.push(line);
    else if (searchTerm(`${title} ${line.label}`).includes(term)) partial.push(line);
  }
  return [...exact, ...partial];
}

export const getStop = (db: Reader, id: string) => timetableReader(db, id).first<Stop>(`SELECT ${stopFields} FROM stops WHERE id = ?`, [id]);

export async function searchStops(db: Reader, query: string, limit = 20) {
  const normalized = searchTerm(query);
  if (!normalized) return [];
  const match = normalized.replace(/[%_\\]/g, '\\$&').replaceAll(' ', '%');
  // The stored search index includes platform codes and may predate the
  // current spelling rules. Match separators without migrating offline data.
  const sql = `
    SELECT ${stopFields} FROM stops WHERE search LIKE ? ESCAPE '\\'
    ORDER BY search NOT LIKE ? ESCAPE '\\', length(name), name, id LIMIT ?
  `;
  const values = [`%${match}%`, `${match}%`, limit];
  const [local, rail] = await Promise.all([db.all<Stop>(sql, values), db.rail?.reader.all<Stop>(sql, values) ?? []]);
  const rank = (stop: Stop) => {
    const name = searchTerm(stop.name);
    return name === normalized || searchTerm(stop.code ?? '') === normalized ? 0 : name.startsWith(normalized) ? 1 : 2;
  };
  return [...local, ...rail].sort((a, b) => rank(a) - rank(b)).slice(0, limit);
}

export async function around(db: Reader, point: Point, radius = 2400) {
  const dx = radius / (111_195 * Math.cos(point.lat * Math.PI / 180));
  const dy = radius / 111_195;
  const sql = `SELECT ${stopFields} FROM stops WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?`;
  const values = [point.lat - dy, point.lat + dy, point.lon - dx, point.lon + dx];
  const [local, rail] = await Promise.all([db.all<Stop>(sql, values), db.rail?.reader.all<Stop>(sql, values) ?? []]);
  const rows = [...local, ...rail];
  return rows.map((row) => ({ ...row, distance: meters(row, point) })).filter((row) => row.distance <= radius)
    .sort((a, b) => a.distance - b.distance);
}

export function groupStops<T extends Stop>(stops: T[], limit = 12) {
  const seen: T[] = [];
  for (const stop of stops) {
    if (!seen.some((prior) => prior.name === stop.name && meters(prior, stop) < 280)) seen.push(stop);
    if (seen.length === limit) break;
  }
  return seen;
}

export async function platforms(db: Reader, stop: Stop) {
  return (await around(db, stop, 280)).filter((item) => item.name === stop.name && isRail(item.id) === isRail(stop.id));
}

export async function platformServices(db: Reader, ids: string[]): Promise<{ stop: string; route: string; terminus: string | null }[]> {
  if (!ids.length) return [];
  if (db.rail && ids.some(isRail)) {
    const [local, rail] = await Promise.all([
      platformServices(db, ids.filter((id) => !isRail(id))),
      platformServices(db.rail.reader, ids.filter(isRail)),
    ]);
    return [...local, ...rail];
  }
  return db.all<{ stop: string; route: string; terminus: string | null }>(`
    SELECT x.stop, ${tripLine} AS route, ${terminalName} AS terminus FROM times x JOIN trips t ON t.id = x.trip
    WHERE x.stop IN (${ids.map(() => '?').join(',')}) AND x.pickup = 0
      AND EXISTS (SELECT 1 FROM times next WHERE next.trip = x.trip AND next.seq > x.seq)
    GROUP BY x.stop, ${tripLine}, terminus
    ORDER BY count(*) DESC, route, terminus
  `, ids);
}

export const tripTerminus = (db: Reader, trip: string) => timetableReader(db, trip).first<{ name: string }>(`
  SELECT s.name FROM times last JOIN stops s ON s.id = last.stop
  WHERE last.trip = ? ORDER BY last.seq DESC LIMIT 1
`, [trip]);
export const lineNineTripVia = (db: Reader, trip: string) => db.first<{ via: string | null }>(
  `SELECT ${lineNineVia} AS via FROM trips t WHERE t.id = ? AND t.route = '09'`, [trip],
);

export type Departure = {
  trip: string; route: string; stop: string; stopName: string; headsign: string; scheduled: number; time: number; live: boolean; via?: string | null; date?: string;
};

export async function departures(
  db: Reader, meta: Metadata, ids: string[], at: number, live?: Feed, line?: string, hours = 5, max = 18, referenceNow = at,
  direction?: string, include?: (departure: Departure) => boolean,
): Promise<Departure[]> {
  if (db.rail && ids.some(isRail)) {
    const [local, rail] = await Promise.all([
      departures(db, meta, ids.filter((id) => !isRail(id)), at, live, line, hours, max, referenceNow, direction, include),
      departures(db.rail.reader, db.rail.info, ids.filter(isRail), at, undefined, line, hours, max, referenceNow, direction, include),
    ]);
    return [...local, ...rail].sort((a, b) => a.time - b.time).slice(0, max);
  }
  if (!ids.length || !hasDate(meta, compactDate(parisDate(at)))) return [];
  const service = timetableLine(line);
  const predict = predictions(live, referenceNow);
  const end = at + hours * 3600;
  const days = serviceDays(at, end, +meta.maxTime).filter((day) => hasDate(meta, day.date));
  const records = await Promise.all(days.map(async ({ date, weekday, epoch }) => {
    const rows = await db.all<{ trip: string; seq: number; stop: string; stopName: string; route: string; headsign: string; departure: number; via: string | null }>(`
      ${dayServices}
      SELECT x.trip, x.seq, x.stop, s.name AS stopName, ${tripLine} AS route, ${terminalName} AS headsign, x.departure,
        CASE WHEN t.route = '09' THEN ${lineNineVia} END AS via
      FROM times x JOIN trips t ON t.id = x.trip JOIN stops s ON s.id = x.stop JOIN active a ON a.service = t.service
      WHERE x.stop IN (${ids.map(() => '?').join(',')}) AND x.departure BETWEEN ? AND ?
        AND x.pickup = 0 AND EXISTS (SELECT 1 FROM times next WHERE next.trip = x.trip AND next.seq > x.seq)
        AND (? IS NULL OR t.route = ?) AND (? IS NULL OR t.direction = ?) AND (? IS NULL OR ${terminalName} = ?)
    `, [date, date, weekday, date, date, ...ids, at - epoch - (live ? 3600 : 0), end - epoch,
      service.route, service.route, service.direction, service.direction, direction ?? null, direction ?? null]);
    return rows.flatMap((row) => {
      const result = predict(row.trip, date, row.seq, row.stop, epoch + row.departure, 'departure');
      return !result.skipped && result.time >= at && result.time <= end ? [{ ...row, ...result, date }] : [];
    });
  }));
  return records.flat().filter((row) => !include || include(row)).sort((a, b) => a.time - b.time).slice(0, max);
}

export type Connection = {
  trip: string; tripId: string; date: string; epoch: number; route: string; headsign: string;
  from: string; to: string; seq: number; nextSeq: number; arrival: number; departure: number; scheduledDeparture: number;
  scheduledArrival?: number;
  board: boolean; alight: boolean; live: boolean; vehicleAccess: number; fromAccess: number; toAccess: number;
};

export async function connections(db: Reader, meta: Metadata, at: number, end: number, live: Feed | undefined, now: number) {
  const predict = predictions(live, now);
  const rows = await Promise.all(serviceDays(at, end, +meta.maxTime).filter((day) => hasDate(meta, day.date)).map(async ({ date, weekday, epoch }) => {
    const rows = await db.all<{
      trip: string; seq: number; from: string; to: string; nextSeq: number; departure: number; arrival: number;
      pickup: number; dropoff: number; route: string; headsign: string; vehicleAccess: number; fromAccess: number; toAccess: number;
    }>(`
      ${dayServices}
      SELECT x.trip, x.seq, x.stop AS "from", y.stop AS "to", y.seq AS nextSeq, x.departure, y.arrival, x.pickup, y.dropoff, ${tripLine} AS route, t.headsign,
        t.wheelchair AS vehicleAccess, start.wheelchair AS fromAccess, finish.wheelchair AS toAccess
      FROM times x JOIN trips t ON t.id = x.trip JOIN active a ON a.service = t.service
        JOIN times y ON y.trip = x.trip AND y.seq = (SELECT min(n.seq) FROM times n WHERE n.trip = x.trip AND n.seq > x.seq)
        JOIN stops start ON start.id = x.stop JOIN stops finish ON finish.id = y.stop
      WHERE x.departure BETWEEN ? AND ?
    `, [date, date, weekday, date, date, at - epoch - (live ? 3600 : 0), end - epoch]);
    return rows.flatMap((row) => {
      const departure = predict(row.trip, date, row.seq, row.from, epoch + row.departure, 'departure');
      const arrival = predict(row.trip, date, row.nextSeq, row.to, epoch + row.arrival, 'arrival');
      const arrivalTime = Math.max(departure.time, arrival.live && !arrival.skipped ? arrival.time : arrival.scheduled + departure.time - departure.scheduled);
      if (departure.time < at || departure.time > end || arrivalTime > end) return [];
      return [{
        ...row, trip: `${date}/${row.trip}`, tripId: row.trip, date, epoch, departure: departure.time,
        scheduledDeparture: departure.scheduled, scheduledArrival: arrival.scheduled, arrival: arrivalTime, board: row.pickup === 0 && !departure.skipped,
        alight: [0, 3].includes(row.dropoff) && !arrival.skipped, live: departure.live || arrival.live,
      }];
    });
  }));
  return rows.flat().sort((a, b) => a.departure - b.departure || a.seq - b.seq);
}

export type StopVisit = Stop & { seq: number; arrival: number; departure: number; skipped: boolean };

export async function activeTripRun(db: Reader, meta: Metadata, trip: string, now: number, serviceDate?: string) {
  const days = serviceDays(now - 3600, now + 3600, +meta.maxTime)
    .filter(({ date }) => hasDate(meta, date) && (!serviceDate || serviceDate === date));
  const runs = await Promise.all(days.map(async ({ date, weekday, epoch }) => {
    const tripInfo = await db.first<{ route: string; headsign: string; departure: number; arrival: number }>(`
      ${dayServices}
      SELECT ${tripLine} AS route, ${terminalName} AS headsign,
        (SELECT min(x.departure) FROM times x WHERE x.trip = t.id) AS departure,
        (SELECT max(x.arrival) FROM times x WHERE x.trip = t.id) AS arrival
      FROM trips t JOIN active a ON a.service = t.service WHERE t.id = ?
    `, [date, date, weekday, date, date, trip]);
    if (!tripInfo || epoch + tripInfo.departure > now + 1200 || epoch + tripInfo.arrival < now - 3600) return null;
    return { ...tripInfo, date, epoch, gap: Math.max(epoch + tripInfo.departure - now, now - epoch - tripInfo.arrival, 0) };
  }));
  return runs.flatMap((run) => run ?? []).sort((a, b) => a.gap - b.gap)[0];
}

export async function rideVisits(
  db: Reader, trip: string, startSequence: number, endSequence: number, epoch: number, date: string, now: number, live?: Feed,
) {
  const rows = await timetableReader(db, trip).all<Stop & { seq: number; arrival: number; departure: number }>(`
    SELECT s.id, s.code, s.name, s.lat, s.lon, s.wheelchair, x.seq, x.arrival, x.departure
    FROM times x JOIN stops s ON s.id = x.stop WHERE x.trip = ? AND x.seq BETWEEN ? AND ? ORDER BY x.seq
  `, [trip, startSequence, endSequence]);
  const predict = predictions(live, now);
  let latest = -Infinity;
  return rows.map((row): StopVisit => {
    const arrival = predict(trip, date, row.seq, row.id, epoch + row.arrival, 'arrival');
    const departure = predict(trip, date, row.seq, row.id, epoch + row.departure, 'departure');
    const effectiveArrival = Math.max(latest, arrival.time);
    latest = Math.max(effectiveArrival, departure.time);
    return { ...row, arrival: effectiveArrival, departure: latest, skipped: departure.skipped };
  });
}

export type Variant = { shape: string | null; direction: number | null; headsign: string; trip: string; count: number };

export async function variants(db: Reader, id: string) {
  const { route, direction } = timetableLine(id);
  return timetableReader(db, id).all<Variant>(`
    SELECT shape, direction, headsign, min(id) AS trip, count(*) AS count
    FROM trips WHERE route = ? AND (? IS NULL OR direction = ?) GROUP BY direction, shape, headsign ORDER BY direction, count DESC, headsign
  `, [route, direction, direction]);
}

export async function variantStops(db: Reader, trip: string) {
  return timetableReader(db, trip).all<Stop & { seq: number }>(`
    SELECT s.id, s.code, s.name, s.lat, s.lon, s.wheelchair, x.seq FROM times x JOIN stops s ON s.id = x.stop WHERE x.trip = ? ORDER BY x.seq
  `, [trip]);
}

export const shapePoints = (db: Reader, shape: string | null) => shape
  ? timetableReader(db, shape).all<Point>('SELECT lat, lon FROM shapes WHERE shape = ? ORDER BY seq', [shape])
  : Promise.resolve([]);
