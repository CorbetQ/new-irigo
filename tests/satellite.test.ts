import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { countdown, departurePair } from '../src/data/satellite';
import type { Departure } from '../src/data/network';

const departure = (trip: string, time: number, patch: Partial<Departure> = {}): Departure => ({
  trip, stop: '1RALL', stopName: 'Ralliement', time, scheduled: time, live: false,
  route: 'C', headsign: 'Belle-Beille Campus', ...patch,
});

test('le départ suivant reste celui de la même ligne, au même arrêt et dans le même sens', () => {
  const list = [
    departure('a', 60), departure('b', 110, { stopName: 'Molière' }),
    departure('c', 180, { route: 'B' }), departure('d', 260),
  ];
  const { next, other } = departurePair(list);
  assert.equal(next?.trip, 'd');
  assert.equal(other?.trip, 'c');
});

test('la carte associe les variantes de la 9 et distingue le retour des autres lignes', () => {
  const nine = { route: '09', headsign: 'Écouflant Éventard' };
  const first = departure('a', 10, { ...nine, via: 'ZI' });
  const next = departure('b', 210, { ...nine, headsign: 'Écouflant Éventard via Hippodrome' });
  const other = departure('c', 60, { route: '09', stop: '2RALL', headsign: 'Gare' });
  const elsewhere = departure('d', 30, { ...nine, stopName: 'Foch' });
  const different = departure('e', 20);
  assert.deepEqual(departurePair([first, different, elsewhere, other, next]), { next, other });
  assert.equal(departurePair([first, different]).other, different);
  assert.equal(departurePair([first, first, elsewhere]).next, undefined);
  assert.deepEqual(departurePair([]), {});
});

test('le passage est arrondi à la minute supérieure sans afficher de durée négative', () => {
  assert.equal(countdown(601, 540), '2 min');
  assert.equal(countdown(600, 540), '1 min');
  assert.equal(countdown(540, 540), 'Imminent');
  assert.equal(countdown(539, 540), 'Imminent');
});
