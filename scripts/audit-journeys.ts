import { DatabaseSync } from 'node:sqlite';
import { planJourney, type PlanningOptions } from '../src/data/journey';
import { getStop, metadata, type Reader } from '../src/data/network';
import { clock, localDeparture, parisDate } from '../src/data/time';

async function main() {
  const sources: DatabaseSync[] = [];
  let segments = 0;
  function read(file: string): Reader {
    const db = new DatabaseSync('assets/' + file + '.db', { readOnly: true });
    sources.push(db);
    return {
      async all<T>(sql: string, values = []) {
        const rows = db.prepare(sql).all(...values);
        if (sql.includes('AS nextSeq')) segments += rows.length;
        return rows as T[];
      },
      async first<T>(sql: string, values = []) { return (db.prepare(sql).get(...values) as T) ?? null; },
    };
  }
  try {
    const db = read('transit'), graph = read('walking'), rail = read('ter');
    const info = await metadata(db);
    db.rail = { reader: rail, info: await metadata(rail) };
    const first = [info.start, db.rail.info.start].sort().at(-1)!.replace(/^(....)(..)(..)$/, '$1-$2-$3');
    const day = parisDate(localDeparture(process.argv[2] ?? first, '12:00'));
    const date = day.toString();
    const start = localDeparture(date, '07:00');
    console.log('Horaires théoriques', date);
    const cases: [string, string, PlanningOptions][] = [
      ['1RALL', '1BBCA', {}], ['1LGAR', '1MONP', {}], ['1ANRO', '1FMBL', {}],
      ['HIPPODRO', 'EVENTARD', { maxWalkMeters: 600 }],
      ['1RALL', '1BBCA', { arriveBy: start + 7200 }],
      ['1RALL', '1BBCA', { lastReturn: true, arriveBy: localDeparture(day.add({ days: 1 }).toString(), '03:00') }],
    ];
    for (const [a, b, criteria] of cases) {
      const from = await getStop(db, a), to = await getStop(db, b);
      if (!from || !to) throw new Error('Arrêt inconnu ' + a + ' ou ' + b);
      segments = 0;
      const t = performance.now();
      const options = await planJourney(db, graph, info, { ...from, stop: a }, { ...to, stop: b }, start, start, undefined, false, criteria);
      console.log(from.name, '→', to.name, criteria, Math.round(performance.now() - t), 'ms', segments, 'segments');
      for (const trip of options) console.log(' ', clock(trip.departure), clock(trip.arrival),
        trip.legs.map(leg => leg.kind === 'ride' ? leg.route : leg.meters + 'm').join(' '));
    }
  } finally { for (const source of sources) source.close(); }
}

void main();
