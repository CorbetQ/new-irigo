import { unzipSync, strFromU8 } from 'fflate';

export type SqlValue = string | number | null;
export interface ImportDatabase {
  exec(sql: string): Promise<void>;
  prepare(sql: string): Promise<{
    run(values: SqlValue[]): Promise<void>;
    close(): Promise<void>;
  }>;
}

export const GTFS = 'https://chouette.enroute.mobi/api/v1/datas/Irigo/gtfs.zip';
export const DATA_SCHEMA = 1;

export const schema = `
PRAGMA user_version = ${DATA_SCHEMA};
CREATE TABLE metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE routes (id TEXT PRIMARY KEY, name TEXT NOT NULL, label TEXT NOT NULL, mode INTEGER NOT NULL, color TEXT, text_color TEXT, category TEXT NOT NULL);
CREATE TABLE stops (id TEXT PRIMARY KEY, code TEXT, name TEXT NOT NULL, search TEXT NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, wheelchair INTEGER NOT NULL);
CREATE TABLE trips (id TEXT PRIMARY KEY, route TEXT NOT NULL REFERENCES routes(id), service TEXT NOT NULL, headsign TEXT, direction INTEGER, shape TEXT, wheelchair INTEGER NOT NULL);
CREATE TABLE times (trip TEXT NOT NULL REFERENCES trips(id), seq INTEGER NOT NULL, stop TEXT NOT NULL REFERENCES stops(id), arrival INTEGER NOT NULL, departure INTEGER NOT NULL, pickup INTEGER NOT NULL, dropoff INTEGER NOT NULL, PRIMARY KEY(trip, seq)) WITHOUT ROWID;
CREATE TABLE dates (service TEXT NOT NULL, date TEXT NOT NULL, active INTEGER NOT NULL, PRIMARY KEY(date, service)) WITHOUT ROWID;
CREATE TABLE calendar (service TEXT PRIMARY KEY, start TEXT NOT NULL, end TEXT NOT NULL, days TEXT NOT NULL);
CREATE TABLE shapes (shape TEXT NOT NULL, seq INTEGER NOT NULL, lat REAL NOT NULL, lon REAL NOT NULL, PRIMARY KEY(shape, seq)) WITHOUT ROWID;
`;

export function normalize(text: string) {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
}

export const schoolLines = 'Lignes scolaires';
export const categories = [
  'Tramway', 'Lignes majeures', 'Lignes de proximité', 'Lignes express',
  'Lignes suburbaines', 'Lignes de nuit', schoolLines, 'Lignes spéciales', 'Trains TER',
] as const;

export function category(name: string, mode: number) {
  if (mode === 0) return categories[0];
  if (mode === 2) return categories[8];
  if (/^[1-4]$/.test(name)) return categories[1];
  if (/^(5[ab]?|[6-9]|1[0-2])$/i.test(name)) return categories[2];
  if (/^E\d+$/i.test(name)) return categories[3];
  if (/^(3\d|4[0-2])$/.test(name)) return categories[4];
  if (/^N\d+$/i.test(name)) return categories[5];
  if (/^\d{3}$/.test(name)) return schoolLines;
  return categories[7];
}

function* csvRows(text: string): Generator<string[], void> {
  let row: string[] = [];
  let value = '';
  let quoted = false;
  for (let i = text.charCodeAt(0) === 0xfeff ? 1 : 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        value += '"';
        i++;
      } else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"' && value === '') quoted = true;
    else if (char === ',') {
      row.push(value);
      value = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++;
      if (row.length || value) yield [...row, value];
      row = [];
      value = '';
    } else value += char;
  }
  if (quoted) throw new Error('Champ CSV non fermé');
  if (row.length || value) yield [...row, value];
}

export function* records(text: string) {
  const rows = csvRows(text);
  const fields = rows.next().value;
  if (!fields) return;
  for (const row of rows) {
    if (row.length !== fields.length) throw new Error('Ligne CSV incomplète');
    yield Object.fromEntries(fields.map((field, index) => [field, row[index]]));
  }
}

export function seconds(value: string) {
  const match = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(value);
  if (!match) throw new Error(`Heure GTFS incorrecte (${value})`);
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

const fileNames = ['agency', 'feed_info', 'routes', 'stops', 'trips', 'stop_times', 'calendar', 'calendar_dates', 'shapes'];
const weekdays = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];

export async function importGtfs(db: ImportDatabase, zip: Uint8Array, etag: string, today: string) {
  if (zip.length > 32_000_000) throw new Error('Archive GTFS trop importante');
  const files = unzipSync(zip, {
    filter: (file) => fileNames.includes(file.name.replace(/\.txt$/, '')) && (file.originalSize < 48_000_000 || file.originalSize === 0xffffffff),
  });
  if (Object.values(files).some((file) => file.length > 48_000_000)) throw new Error('Entrée GTFS trop importante');
  const read = (name: string, optional = false) => {
    const file = files[`${name}.txt`];
    if (!optional && !file) throw new Error(`Fichier GTFS manquant (${name})`);
    return records(file ? strFromU8(file) : '');
  };
  const feed = read('feed_info').next().value;
  const agency = read('agency').next().value;
  if (agency?.agency_timezone !== 'Europe/Paris' || !feed?.feed_start_date || !feed.feed_end_date ||
    !/^\d{8}$/.test(feed.feed_start_date) || !/^\d{8}$/.test(feed.feed_end_date) ||
    feed.feed_end_date < today || feed.feed_start_date > today) {
    throw new Error('Période ou fuseau des horaires non pris en charge');
  }

  async function insert<T>(table: string, width: number, rows: Iterable<T>, map: (row: T) => SqlValue[]) {
    const placeholders = `(${Array(width).fill('?').join(',')})`;
    const batchSize = Math.floor(900 / width);
    const full = await db.prepare(`INSERT INTO ${table} VALUES ${Array(batchSize).fill(placeholders).join(',')}`);
    let batch: SqlValue[] = [];
    let count = 0;
    try {
      for (const row of rows) {
        const values = map(row);
        if (values.some((value) => value === undefined || (typeof value === 'number' && !Number.isFinite(value)))) {
          throw new Error(`Donnée GTFS invalide (${table})`);
        }
        batch.push(...values);
        count++;
        if (batch.length === width * batchSize) {
          await full.run(batch);
          batch = [];
        }
      }
      if (batch.length) {
        const rest = await db.prepare(`INSERT INTO ${table} VALUES ${Array(batch.length / width).fill(placeholders).join(',')}`);
        try { await rest.run(batch); } finally { await rest.close(); }
      }
      return count;
    } finally { await full.close(); }
  }

  await db.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;');
  try {
    await db.exec(schema);
    const routes = await insert('routes', 7, read('routes'), (r) => [
      r.route_id, r.route_short_name || r.route_id, r.route_long_name || r.route_short_name,
      +r.route_type, r.route_color || null, r.route_text_color || null, category(r.route_short_name, +r.route_type),
    ]);
    const stops = await insert('stops', 7, read('stops'), (r) => [
      r.stop_id, r.stop_code || null, r.stop_name, normalize(`${r.stop_name} ${r.stop_code || ''}`), +r.stop_lat, +r.stop_lon, +(r.wheelchair_boarding || 0),
    ]);
    const trips = await insert('trips', 7, read('trips'), (r) => [
      r.trip_id, r.route_id, r.service_id, r.trip_headsign || r.trip_short_name || '', r.direction_id === '' ? null : +(r.direction_id || 0),
      r.shape_id || null, +(r.wheelchair_accessible || 0),
    ]);
    let maxTime = 0;
    const departures = await insert('times', 7, read('stop_times'), (r) => {
      const arrival = seconds(r.arrival_time || r.departure_time);
      const departure = seconds(r.departure_time || r.arrival_time);
      maxTime = Math.max(maxTime, arrival, departure);
      return [r.trip_id, +r.stop_sequence, r.stop_id, arrival, departure, +(r.pickup_type || 0), +(r.drop_off_type || 0)];
    });
    const calendar = await insert('calendar', 4, read('calendar', true), (r) => [
      r.service_id, r.start_date, r.end_date, weekdays.map((day) => r[day]).join(''),
    ]);
    const exceptions = await insert('dates', 3, read('calendar_dates', true), (r) => [r.service_id, r.date, r.exception_type === '1' ? 1 : 0]);
    const shapes = await insert('shapes', 4, read('shapes', true), (r) => [r.shape_id, +r.shape_pt_sequence, +r.shape_pt_lat, +r.shape_pt_lon]);
    if (routes < 3 || stops < 10 || trips < 10 || departures < 50 || !(calendar || exceptions)) {
      throw new Error('Données réseau incomplètes');
    }
    await insert('metadata', 2, Object.entries({
      etag, start: feed.feed_start_date, end: feed.feed_end_date, importedAt: new Date().toISOString(), maxTime: String(maxTime),
    }), (entry) => entry);
    await db.exec(`
      CREATE INDEX times_stop_departure ON times(stop, departure);
      CREATE INDEX times_departure ON times(departure);
      CREATE INDEX trips_route ON trips(route, direction, shape);
      CREATE INDEX stops_position ON stops(lat, lon);
      COMMIT;
    `);
    return { start: feed.feed_start_date, end: feed.feed_end_date, routes, stops, trips, departures, shapes };
  } catch (error) {
    await db.exec('ROLLBACK;');
    throw error;
  }
}
