import { DatabaseSync } from 'node:sqlite';
import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import { dirname } from 'node:path';
import { GTFS, importGtfs, type ImportDatabase } from '../src/data/gtfs';
import { compactDate, nowSeconds, parisDate } from '../src/data/time';

async function main() {
  const output = process.argv[2] || 'assets/transit.db';
  const source = process.argv[3];
  const pending = `${output}.pending`;
  await mkdir(dirname(output), { recursive: true });
  await rm(pending, { force: true });
  const response = source ? null : await fetch(GTFS, { signal: AbortSignal.timeout(45_000) });
  if (response && !response.ok) throw new Error(`GTFS HTTP ${response.status}`);
  const data = source ? await readFile(source) : new Uint8Array(await response!.arrayBuffer());
  const sqlite = new DatabaseSync(pending);
  const database: ImportDatabase = {
    async exec(sql) { sqlite.exec(sql); },
    async prepare(sql) {
      const stmt = sqlite.prepare(sql);
      return { async run(params) { stmt.run(...params); }, async close() {} };
    },
  };
  try {
    const summary = await importGtfs(database, data, response?.headers.get('etag') ?? '', compactDate(parisDate(nowSeconds())));
    sqlite.close();
    await rename(pending, output);
    console.log(JSON.stringify(summary, null, 2));
  } catch (error) {
    sqlite.close();
    await rm(pending, { force: true });
    throw error;
  }
}

main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
