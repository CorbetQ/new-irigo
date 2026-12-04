import * as SQLite from 'expo-sqlite';
import { splitSavedBoardLine, validBoard, type LiveBoard } from './live-board';
import { completeTrip, isPoint, splitSavedFollowLines, type CompletedTrip, type FollowSession, type SavedPlace } from './personal';
import { stagesFor } from './navigation';
import { nowSeconds } from './time';
import type { TripPlan } from './trip-plan';

let opening: Promise<SQLite.SQLiteDatabase> | undefined;
let writeTail: Promise<unknown> = Promise.resolve();

async function open() {
  const db = await SQLite.openDatabaseAsync('maine-personnel.db');
  try {
    await db.execAsync(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 4000;
      CREATE TABLE IF NOT EXISTS places (id TEXT PRIMARY KEY NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS completed_trips (id TEXT PRIMARY KEY NOT NULL, finished INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS completed_trips_finished ON completed_trips(finished DESC);
      CREATE TABLE IF NOT EXISTS active_follow (slot INTEGER PRIMARY KEY CHECK (slot = 1), body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS traffic_sent (key TEXT PRIMARY KEY NOT NULL, sent INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS live_boards (id TEXT PRIMARY KEY NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS trip_plans (id TEXT PRIMARY KEY NOT NULL, created INTEGER NOT NULL, body TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS installation (slot INTEGER PRIMARY KEY CHECK (slot = 1), id TEXT NOT NULL);
    `);
    return db;
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

async function database() {
  opening ??= open().catch((error) => { opening = undefined; throw error; });
  return opening;
}

export async function createPersonalId() {
  const row = await (await database()).getFirstAsync<{ id: string }>('SELECT lower(hex(randomblob(16))) AS id');
  if (!row?.id) throw new Error('Impossible de créer l’identifiant');
  return row.id;
}

async function transaction<T>(work: (db: SQLite.SQLiteDatabase) => Promise<T>) {
  const result = writeTail.then(async () => {
    const db = await database();
    let value!: T;
    await db.withExclusiveTransactionAsync(async (txn) => {
      await txn.execAsync('PRAGMA busy_timeout = 4000');
      value = await work(txn);
    });
    return value;
  });
  writeTail = result.catch(() => {});
  return result;
}

function body<T>(row: { body: string } | null) {
  return row ? JSON.parse(row.body) as T : null;
}

export async function savedPlaces() {
  return (await (await database()).getAllAsync<{ body: string }>('SELECT body FROM places ORDER BY created DESC'))
    .map((row) => JSON.parse(row.body) as SavedPlace);
}

export async function writePlace(place: SavedPlace) {
  const label = place.label.trim();
  if (!label || !place.name.trim() || !isPoint(place)) throw new Error('Lieu incomplet');
  await transaction((db) => db.runAsync(`INSERT INTO places (id, created, body) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET body=excluded.body`, [place.id, place.createdAt, JSON.stringify({ ...place, label })]));
}

export const deletePlace = (id: string) => transaction((db) => db.runAsync('DELETE FROM places WHERE id=?', [id]));

export async function readLiveBoards() {
  return (await (await database()).getAllAsync<{ body: string }>('SELECT body FROM live_boards ORDER BY rowid'))
    .map(({ body }) => {
      const board = JSON.parse(body) as LiveBoard;
      return { ...board, lines: board.lines.map(splitSavedBoardLine) };
    });
}

export function writeLiveBoard(board: LiveBoard) {
  const normalized = { ...board, title: board.title.trim(), days: [...new Set(board.days)].sort((a, b) => a - b),
    lines: board.lines.map(splitSavedBoardLine) };
  if (!validBoard(normalized)) throw new Error('Tableau Live incomplet');
  return transaction((db) => db.runAsync(`INSERT INTO live_boards (id, body) VALUES (?, ?)
    ON CONFLICT(id) DO UPDATE SET body=excluded.body`, [board.id, JSON.stringify(normalized)]));
}

export const removeLiveBoard = (id: string) => transaction((db) => db.runAsync('DELETE FROM live_boards WHERE id=?', [id]));

export async function completedTrips() {
  return (await (await database()).getAllAsync<{ body: string }>('SELECT body FROM completed_trips ORDER BY finished DESC, id'))
    .map((row) => JSON.parse(row.body) as CompletedTrip);
}

export async function completedTrip(id: string) {
  return body<CompletedTrip>(await (await database()).getFirstAsync<{ body: string }>('SELECT body FROM completed_trips WHERE id=?', [id]));
}

export const deleteHistory = () => transaction((db) => db.runAsync('DELETE FROM completed_trips'));

export async function tripPlans() {
  return (await (await database()).getAllAsync<{ body: string }>('SELECT body FROM trip_plans ORDER BY created DESC'))
    .map((row) => JSON.parse(row.body) as TripPlan);
}

export async function tripPlan(id: string) {
  return body<TripPlan>(await (await database()).getFirstAsync<{ body: string }>('SELECT body FROM trip_plans WHERE id=?', [id]));
}

export function writeTripPlan(plan: TripPlan) {
  return transaction((db) => db.runAsync(`INSERT INTO trip_plans (id, created, body) VALUES (?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET body=excluded.body`, [plan.id, plan.createdAt, JSON.stringify(plan)]));
}

export const dropTripPlan = (id: string) => transaction((db) => db.runAsync('DELETE FROM trip_plans WHERE id=?', [id]));

export function occupancyReporter() {
  return transaction(async (db) => {
    await db.runAsync('INSERT OR IGNORE INTO installation (slot,id) VALUES (1,lower(hex(randomblob(16))) )');
    const row = await db.getFirstAsync<{ id: string }>('SELECT id FROM installation WHERE slot=1');
    if (!row) throw new Error('Identifiant de signalement indisponible');
    return row.id;
  });
}

async function getFollow(db: SQLite.SQLiteDatabase) {
  const session = body<FollowSession>(await db.getFirstAsync<{ body: string }>('SELECT body FROM active_follow WHERE slot=1'));
  return session ? splitSavedFollowLines(session) : null;
}

export const activeFollow = async () => getFollow(await database());

export function changeFollow(mutate: (current: FollowSession | null) => FollowSession | null) {
  return transaction(async (db) => {
    const before = await getFollow(db);
    const edited = mutate(before);
    if (edited === before) return before;
    if (!edited) {
      await db.runAsync('DELETE FROM active_follow WHERE slot=1');
      return null;
    }
    const after = { ...edited, revision: before?.id === edited.id ? before.revision + 1 : 1 };
    const steps = stagesFor(after.journey).length;
    if (before?.id === after.id && before.index < steps && after.index >= steps && steps) {
      const record = completeTrip(after, nowSeconds());
      await db.runAsync('INSERT OR IGNORE INTO completed_trips (id,finished,body) VALUES (?,?,?)',
        [record.id, record.finishedAt, JSON.stringify(record)]);
      after.liveMode = 'off';
    }
    await db.runAsync(`INSERT INTO active_follow (slot,body) VALUES (1,?) ON CONFLICT(slot) DO UPDATE SET body=excluded.body`, [JSON.stringify(after)]);
    return after;
  });
}

export function claimTraffic(keys: string[], now: number) {
  return transaction(async (db) => {
    await db.runAsync('DELETE FROM traffic_sent WHERE sent < ?', [now - 45 * 86_400]);
    const claimed: string[] = [];
    for (const key of keys) {
      const { changes } = await db.runAsync('INSERT OR IGNORE INTO traffic_sent (key,sent) VALUES (?,?)', [key, now]);
      if (changes) claimed.push(key);
    }
    return claimed;
  });
}

export function releaseTraffic(keys: string[]) {
  return transaction(async (db) => {
    for (const key of keys) await db.runAsync('DELETE FROM traffic_sent WHERE key=?', [key]);
  });
}
