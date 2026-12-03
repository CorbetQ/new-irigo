import { Temporal } from '@js-temporal/polyfill';
import { departures, hasDate, type Metadata, type Reader } from './network';
import { isFresh, maxAge, type Feed } from './realtime';
import { clock, compactDate, parisDate, zone } from './time';

export const weekdays = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
export const boardDurations = [30, 60, 90, 120];
export const validBoardTime = (time: string) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time);

export type BoardLine = {
  route: string;
  name: string;
  stops: string[];
  stopName: string;
  direction: string;
};

export type LiveBoard = {
  id: string;
  title: string;
  time: string;
  days: number[];
  duration: number;
  enabled: boolean;
  lines: BoardLine[];
  updatedAt: number;
};

export type BoardWindow = { key: string; boardId: string; title: string; startsAt: number; endsAt: number };
type BoardDeparture = { time: number; label: string; live: boolean };
export type BoardRow = { line: string; stop: string; direction: string; departures: BoardDeparture[]; covered: boolean };
export type BoardActivity = BoardWindow & { rows: BoardRow[]; liveUntil: number };

export function validBoard(board: LiveBoard) {
  return /^[a-f0-9]{32}$/.test(board.id) && board.title.trim().length > 0 && board.title.length <= 48 &&
    validBoardTime(board.time) && board.days.length > 0 && board.days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7) &&
    boardDurations.includes(board.duration) && typeof board.enabled === 'boolean' && board.lines.length >= 1 && board.lines.length <= 2 &&
    new Set(board.lines.map(({ route }) => route)).size === board.lines.length &&
    board.lines.every(({ route, name, stops, stopName, direction }) =>
      !!route && !!name && !!stopName && !!direction && stops.length >= 1 && stops.every((stop) => !!stop));
}

export function boardWindows(board: LiveBoard, now: number, daysAhead = 8): BoardWindow[] {
  if (!board.enabled || !validBoardTime(board.time)) return [];
  const firstDay = parisDate(now).subtract({ days: 1 });
  const time = Temporal.PlainTime.from(board.time);
  return Array.from({ length: daysAhead + 1 }, (_, index) => firstDay.add({ days: index })).flatMap((date) => {
    if (!board.days.includes(date.dayOfWeek)) return [];
    const startsAt = date.toPlainDateTime(time).toZonedDateTime(zone, { disambiguation: 'compatible' }).epochMilliseconds / 1000;
    const endsAt = startsAt + board.duration * 60;
    return endsAt > now ? [{ key: `${board.id}-${startsAt}`, boardId: board.id, title: board.title, startsAt, endsAt }] : [];
  });
}

export async function boardActivity(db: Reader, meta: Metadata, board: LiveBoard, window: BoardWindow, now: number, feed?: Feed): Promise<BoardActivity> {
  const at = Math.max(now, window.startsAt);
  const hours = Math.max(.5, (window.endsAt + 1800 - at) / 3600);
  const covered = hasDate(meta, compactDate(parisDate(at)));
  const rows = await Promise.all(board.lines.map(async (line): Promise<BoardRow> => {
    const items = covered ? await departures(db, meta, line.stops, at, feed, line.route, hours, 18, now, line.direction) : [];
    const trips = new Set<string>();
    const times = items.flatMap((item) => {
      if (trips.has(item.trip)) return [];
      trips.add(item.trip);
      return [{ time: item.time, label: clock(item.time), live: item.live }];
    }).slice(0, 12);
    return { line: line.name.slice(0, 8), stop: line.stopName.slice(0, 60), direction: line.direction.slice(0, 60), departures: times, covered };
  }));
  const liveUntil = feed && isFresh(feed, 'trip', now) && rows.some((row) => row.departures.some(({ live }) => live))
    ? Math.floor(Math.min(feed.header.timestamp!, feed.receivedAt)) + maxAge.trip : 0;
  return { ...window, rows, liveUntil };
}
