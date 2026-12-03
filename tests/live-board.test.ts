import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { boardWindows, validBoard, type BoardLine, type LiveBoard } from '../src/data/live-board';
import { clock, localDeparture, parisDate } from '../src/data/time';

const line: BoardLine = { route: 'A', name: 'A', stops: ['1RALL'], stopName: 'Ralliement', direction: 'Roseraie' };
const morning: LiveBoard = {
  id: 'a'.repeat(32), title: 'Aller au travail', time: '07:30', days: [1, 2, 3, 4, 5], duration: 60, enabled: true,
  lines: [line, { ...line, route: 'C', name: 'C' }], updatedAt: 0,
};

test('un tableau accepte une ou deux lignes distinctes et un créneau valide', () => {
  assert.equal(validBoard(morning), true);
  assert.equal(validBoard({ ...morning, lines: [line] }), true);
  assert.equal(validBoard({ ...morning, lines: [line, line] }), false);
  assert.equal(validBoard({ ...morning, lines: [...morning.lines, { ...line, route: 'B' }] }), false);
  assert.equal(validBoard({ ...morning, time: '24:00' }), false);
  assert.equal(validBoard({ ...morning, days: [] }), false);
});

test('aller et retour gardent chacun leur créneau et suivent les jours ouvrés', () => {
  const friday = localDeparture('2026-12-04', '07:50');
  const evening = { ...morning, id: 'b'.repeat(32), title: 'Retour', time: '17:10' };
  const [active, next] = boardWindows(morning, friday);
  const [returnHome] = boardWindows(evening, friday);
  assert.ok(active.startsAt < friday && active.endsAt > friday);
  assert.equal(parisDate(next.startsAt).toString(), '2026-12-07');
  assert.equal(clock(next.startsAt), '07:30');
  assert.equal(clock(returnHome.startsAt), '17:10');
  assert.notEqual(active.key, returnHome.key);
  assert.deepEqual(boardWindows({ ...morning, enabled: false }, friday), []);
});

test('un créneau continue après minuit et se déclenche une fois au changement d’heure', () => {
  const afterMidnight = localDeparture('2026-12-05', '00:20');
  const late = { ...morning, time: '23:50', days: [5] };
  assert.equal(boardWindows(late, afterMidnight)[0].endsAt, localDeparture('2026-12-05', '00:50'));
  const repeated = boardWindows({ ...morning, days: [7], time: '02:30' }, localDeparture('2026-10-25', '01:00'), 1);
  assert.equal(repeated.length, 1);
  assert.equal(clock(repeated[0].startsAt), '02:30');
});
