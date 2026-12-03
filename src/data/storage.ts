import * as SQLite from 'expo-sqlite';
import Storage from 'expo-sqlite/kv-store';
import { Directory } from 'expo-file-system';
import { DATA_SCHEMA, GTFS, importGtfs, type ImportDatabase } from './gtfs';
import { metadata, type Metadata, type Reader } from './network';
import { compactDate, nowSeconds, parisDate } from './time';

const bundled = 'irigo-bundled-v1.db';
const walking = 'irigo-walking-v3.db';
const pointer = 'active-transit-v1';
const candidateName = /^irigo-update-\d+\.db$/;

export type LocalNetwork = { reader: Reader; info: Metadata };
export { Storage };

function reader(db: SQLite.SQLiteDatabase): Reader {
  return {
    all: (sql, values = []) => db.getAllAsync(sql, values),
    first: (sql, values = []) => db.getFirstAsync(sql, values),
  };
}

async function openTransit(name: string): Promise<LocalNetwork> {
  const db = await SQLite.openDatabaseAsync(name);
  try {
    const r = reader(db);
    const version = await r.first<{ user_version: number }>('PRAGMA user_version');
    const info = await metadata(r);
    if (version?.user_version !== DATA_SCHEMA || !info.start || !info.end) throw new Error('Horaires illisibles');
    return { reader: r, info };
  } catch (error) {
    await db.closeAsync();
    throw error;
  }
}

export async function loadLocal() {
  const current = await Storage.getItem(pointer);
  let transit: LocalNetwork | undefined;
  if (current && candidateName.test(current)) {
    try { transit = await openTransit(current); } catch { await Storage.removeItem(pointer); }
  }
  if (!transit) {
    await SQLite.importDatabaseFromAssetAsync(bundled, { assetId: require('../../assets/transit.db') });
    transit = await openTransit(bundled);
  }
  await SQLite.importDatabaseFromAssetAsync(walking, { assetId: require('../../assets/walking.db') });
  const footsteps = reader(await SQLite.openDatabaseAsync(walking));
  try {
    const directory = new Directory(SQLite.defaultDatabaseDirectory);
    for (const file of directory.list()) {
      if (file.name === 'irigo-walking-v2.db' || (candidateName.test(file.name) && file.name !== current)) {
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
    return { reader: r, info };
  } catch (error) {
    await db.closeAsync();
    await SQLite.deleteDatabaseAsync(name);
    throw error;
  }
}
