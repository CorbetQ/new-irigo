import * as SQLite from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { Directory } from 'expo-file-system';
import { DATA_SCHEMA, GTFS, importGtfs, type ImportDatabase } from './gtfs';
import { metadata, type Metadata, type Reader } from './network';
import { compactDate, nowSeconds, parisDate } from './time';
import { activeFollow } from './personal-store';

const bundled = 'irigo-bundled-v1.db';
const walking = 'irigo-walking-v4.db';
const railBundle = 'maine-ter-v240.db';
const pointer = 'active-transit-v1';
const candidateName = /^irigo-update-\d+\.db$/;

export type LocalNetwork = { reader: Reader; info: Metadata; name: string };
export { Storage };
let latest: LocalNetwork | undefined;
let pinned: { name: string; network: Promise<LocalNetwork> } | undefined;
let openingRail: Promise<LocalNetwork> | undefined;

function reader(db: SQLite.SQLiteDatabase): Reader {
  return {
    all: (sql, values = []) => db.getAllAsync(sql, values),
    first: (sql, values = []) => db.getFirstAsync(sql, values),
  };
}

async function loadRail() {
  openingRail ??= (async () => {
    await SQLite.importDatabaseFromAssetAsync(railBundle, { assetId: require('../../assets/ter.db') });
    const r = reader(await SQLite.openDatabaseAsync(railBundle));
    return { reader: r, info: await metadata(r), name: railBundle };
  })();
  try { return await openingRail; }
  catch { openingRail = undefined; return undefined; }
}

async function openTransit(name: string): Promise<LocalNetwork> {
  const db = await SQLite.openDatabaseAsync(name);
  try {
    const r = reader(db);
    const version = await r.first<{ user_version: number }>('PRAGMA user_version');
    const info = await metadata(r);
    if (version?.user_version !== DATA_SCHEMA || !info.start || !info.end) throw new Error('Horaires illisibles');
    r.rail = await loadRail();
    return { reader: r, info, name };
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

async function loadTransit() {
  const current = await Storage.getItem(pointer);
  if (latest?.name === (current ?? bundled)) return { transit: latest, current };
  let transit: LocalNetwork | undefined;
  if (current && candidateName.test(current)) {
    try { transit = await openTransit(current); } catch { await Storage.removeItem(pointer); }
  }
  if (!transit) {
    await SQLite.importDatabaseFromAssetAsync(bundled, { assetId: require('../../assets/transit.db') });
    transit = await openTransit(bundled);
  }
  latest = transit;
  return { transit, current };
}

export async function transitForFollow(name?: string) {
  if (name && (name === bundled || candidateName.test(name))) {
    if (latest?.name === name) return latest;
    if (pinned?.name !== name) pinned = { name, network: openTransit(name) };
    const selection = pinned;
    try { return await selection.network; } catch { if (pinned === selection) pinned = undefined; }
  }
  return (await loadTransit()).transit;
}

export async function loadLocal() {
  const { transit, current } = await loadTransit();
  await SQLite.importDatabaseFromAssetAsync(walking, { assetId: require('../../assets/walking.db') });
  const footsteps = reader(await SQLite.openDatabaseAsync(walking));
  try {
    const followed = (await activeFollow())?.timetableName;
    const directory = new Directory(SQLite.defaultDatabaseDirectory);
    for (const file of directory.list()) {
      if (['irigo-walking-v2.db', 'irigo-walking-v3.db'].includes(file.name) ||
        (candidateName.test(file.name) && file.name !== current && file.name !== followed)) {
        await SQLite.deleteDatabaseAsync(file.name);
      }
    }
  } catch {
    // Cleanup is optional when storage is temporarily unavailable.
  }
  return { transit, footsteps };
}

export async function retrieveTransit(current: LocalNetwork, signal: AbortSignal) {
  const response = await fetch(GTFS, {
    signal, headers: current.info.etag ? { 'If-None-Match': current.info.etag } : undefined,
  });
  if (response.status === 304) return null;
  if (!response.ok) throw new Error(`Horaires indisponibles (HTTP ${response.status})`);
  if (Number(response.headers.get('content-length')) > 32_000_000) throw new Error('Archive GTFS trop importante');
  const bytes = new Uint8Array(await response.arrayBuffer());
  const name = `irigo-update-${Date.now()}.db`;
  const db = await SQLite.openDatabaseAsync(name);
  const adapter: ImportDatabase = {
    exec: (sql) => db.execAsync(sql),
    async prepare(sql) {
      const statement = await db.prepareAsync(sql);
      return {
        async run(params) { await statement.executeAsync(params); },
        close: () => statement.finalizeAsync(),
      };
    },
  };
  try {
    await importGtfs(adapter, bytes, response.headers.get('ETag') || '', compactDate(parisDate(nowSeconds())));
    const r = reader(db);
    const info = await metadata(r);
    if (info.end < current.info.end || signal.aborted) {
      await db.closeAsync();
      await SQLite.deleteDatabaseAsync(name);
      return null;
    }
    await Storage.setItem(pointer, name);
    r.rail = current.reader.rail ?? await loadRail();
    latest = { reader: r, info, name };
    return latest;
  } catch (error) {
    await db.closeAsync();
    await SQLite.deleteDatabaseAsync(name);
    throw error;
  }
}
