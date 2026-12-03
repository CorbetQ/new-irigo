import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { departureDestination } from '../src/data/destination';
import { journeyBounds, ridePath } from '../src/data/journey-map';
import { changeDeparturePart, clock, localDeparture, parisDate } from '../src/data/time';

test('les mentions via et par sont séparées du terminus affiché', () => {
  assert.deepEqual(departureDestination('ECOUFLANT Eventard par Hippodrome'), { name: 'Écouflant Éventard', via: 'Hippodrome' });
  assert.deepEqual(departureDestination('ÉCOUFLANT Éventard via ZI'), { name: 'Écouflant Éventard', via: 'ZI' });
  assert.deepEqual(departureDestination('LES PONTS-DE-CÉ Moulin Marcille', 'ZI'), { name: 'Les Ponts-de-Cé Moulin Marcille', via: 'ZI' });
});

test('les sélecteurs préservent l’autre partie du départ dans le fuseau d’Angers', () => {
  const previous = localDeparture('2026-12-03', '07:35');
  const date = changeDeparturePart(previous, localDeparture('2026-12-15', '18:50'), 'date');
  const time = changeDeparturePart(date, localDeparture('2026-12-03', '00:15'), 'time');
  assert.equal(parisDate(date).toString(), '2026-12-15');
  assert.equal(clock(date), '07:35');
  assert.equal(parisDate(time).toString(), '2026-12-15');
  assert.equal(clock(time), '00:15');
  const winter = localDeparture('2027-03-27', '02:30');
  const summer = localDeparture('2027-03-28', '10:00');
  assert.equal(clock(changeDeparturePart(winter, summer, 'date')), '03:30');
});

test('la carte recadre uniquement la portion parcourue, y compris sur une boucle', () => {
  const start = { lat: 47.47, lon: -.551 };
  const turn = { lat: 47.476, lon: -.551 };
  const middle = { lat: 47.476, lon: -.539 };
  const alight = { lat: 47.47, lon: -.539 };
  const end = { lat: 47.47, lon: -.529 };
  const shape = [start, turn, middle, alight, start, end];
  const { path, approximate } = ridePath([start, turn, alight, start, end], shape, 2, 4);
  assert.ok(!approximate);
  assert.deepEqual(path[0], alight);
  assert.deepEqual(path.at(-1), end);
  assert.ok(!path.includes(turn));
  const [west, south, east, north] = journeyBounds(path);
  assert.ok(west < start.lon && east > end.lon && south < alight.lat && north > end.lat);
  assert.equal(ridePath([start, turn, alight], [], 1, 2).approximate, true);
});
