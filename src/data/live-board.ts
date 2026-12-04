import { Temporal } from '@js-temporal/polyfill';
import { departureDestination, destinationKey } from './destination';
import { lineFive, lineFiveHeadsign } from './line-five';
import { departures, getStop, hasDate, platforms, type Metadata, type Reader } from './network';
import { isFresh, maxAge, type Feed } from './realtime';
import { compactDate, parisDate, zone } from './time';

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
type BoardDeparture = { trip: string; time: number; live: boolean; via?: string };
export type BoardRow = { line: string; stop: string; direction: string; departures: BoardDeparture[]; covered: boolean };
export type BoardActivity = BoardWindow & { rows: BoardRow[]; liveUntil: number };

export function splitSavedBoardLine(line: BoardLine): BoardLine {
  const direction = line.route === lineFive ? lineFiveHeadsign(line.direction) : undefined;
  return direction ? { ...line, route: direction.id, name: direction.name } : line;
}

export function boardDirections(services: { route: string; stop: string; terminus: string | null }[]) {
  const grouped = new Map<string, Pick<BoardLine, 'route' | 'direction' | 'stops'>>();
  for (const { route, stop, terminus } of services) {
    if (!terminus) continue;
    const key = `${route}/${destinationKey(terminus)}`;
    const choice = grouped.get(key);
    if (!choice) grouped.set(key, { route, direction: departureDestination(terminus).name, stops: [stop] });
    else if (!choice.stops.includes(stop)) choice.stops.push(stop);
  }
  return [...grouped.values()];
}

export function boardDepartureLabel(time: number, now: number) {
  return `${Math.max(0, Math.ceil((time - now) / 60))} min`;
}

const platformsByReader = new WeakMap<Reader, Map<string, Promise<string[]>>>();

function boardPlatforms(db: Reader, ids: string[]) {
  let groups = platformsByReader.get(db);
  if (!groups) {
    groups = new Map();
    platformsByReader.set(db, groups);
  }
  const key = [...ids].sort().join('\u001f');
  const cached = groups.get(key);
  if (cached) return cached;

  // Existing boards saved only the platforms of the selected headsign. Look
  // up the whole stop so those boards also pick up the grouped departures.
  const result = (async () => {
    const stops = await Promise.all(ids.map((id) => getStop(db, id)));
    const anchor = stops.find((stop) => stop != null);
    return anchor ? [...new Set([...ids, ...(await platforms(db, anchor)).map(({ id }) => id)])] : ids;
  })();
  groups.set(key, result);
  void result.catch(() => groups.delete(key));
  return result;
}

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
  const rows = await Promise.all(board.lines.map(splitSavedBoardLine).map(async (line): Promise<BoardRow> => {
    const key = destinationKey(line.direction);
    const items = covered ? await departures(db, meta, await boardPlatforms(db, line.stops), at, feed, line.route, hours, 18, now,
      undefined, (item) => destinationKey(item.headsign) === key) : [];
    const trips = new Set<string>();
    const times = items.flatMap((item) => {
      if (trips.has(item.trip)) return [];
      trips.add(item.trip);
      return [{ trip: item.trip, time: item.time, live: item.live, via: departureDestination(item.headsign, item.via).via }];
    }).slice(0, 12);
    return {
      line: line.name.slice(0, 8), stop: line.stopName.slice(0, 60),
      direction: departureDestination(line.direction).name.slice(0, 60), departures: times, covered,
    };
  }));
  const liveUntil = feed && isFresh(feed, 'trip', now) && rows.some((row) => row.departures.some(({ live }) => live))
    ? Math.floor(Math.min(feed.header.timestamp!, feed.receivedAt)) + maxAge.trip : 0;
  return { ...window, rows, liveUntil };
}
