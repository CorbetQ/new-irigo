import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import worker from '../services/trajets/worker.mjs';

test('le service public agrège les observations récentes par course et date sans révéler les auteurs', async () => {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../services/trajets/drizzle/0000_affluence.sql', import.meta.url), 'utf8'));
  const env = {
    DB: {
      prepare(sql) {
        return { bind: (...params) => ({
          all: () => ({ results: db.prepare(sql).all(...params) }),
          run: () => ({ meta: db.prepare(sql).run(...params) }),
        }) };
      },
      batch: (statements) => statements.map((statement) => statement.run()),
    },
  };
  const url = 'https://test.invalid/api/v1/occupancy';
  const day = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date()).replaceAll('-', '');
  const devices = ['a'.repeat(32), 'b'.repeat(32)];
  const put = (device, level, trip = 'test-A', date = day) => worker.fetch(new Request(url, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ device, level, trip, day: date }),
  }), env);
  const get = (trip) => worker.fetch(new Request(`${url}?trip=${trip}&day=${day}`), env).then((response) => response.json());
  try {
    assert.equal((await put(devices[0], 'high')).status, 201);
    assert.equal((await put(devices[0], 'high')).status, 429);
    assert.equal((await put(devices[1], 'high')).status, 201);
    assert.equal((await put(devices[1], 'full')).status, 400);
    assert.equal((await put(devices[1], 'low', 'test-A', '20010101')).status, 400);
    const group = await get('test-A');
    assert.deepEqual(Object.keys(group), ['level', 'votes', 'seen']);
    assert.equal(group.level, 'high');
    assert.equal(group.votes, 2);
    assert.deepEqual(await get('test-B'), { level: null, votes: 0, seen: null });
    assert.ok(db.prepare('SELECT reporter FROM occupancy').all().every((row) => row.reporter.length === 64 && !devices.includes(row.reporter)));
    db.exec('UPDATE occupancy SET seen = 0');
    assert.equal((await get('test-A')).votes, 0);
    assert.equal((await put(devices[0], 'low', 'test-B')).status, 201);
    assert.equal(db.prepare('SELECT count(*) AS count FROM occupancy').get().count, 1);
  } finally { db.close(); }
});
