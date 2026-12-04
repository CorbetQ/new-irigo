import { getStop, platforms, type Reader } from './network';
import { displayLineIds } from './line-five';
import { getNotices, isFresh, noticeState, type Feed, type Notice } from './realtime';
import type { Preferences } from './preferences';
import { parisDate } from './time';

export function affectsFavorites(notice: Notice, prefs: Pick<Preferences, 'lines' | 'stops'>) {
  const lines = displayLineIds(prefs.lines);
  return notice.general || displayLineIds(notice.routes).some((id) => lines.includes(id)) ||
    notice.stops.some((id) => prefs.stops.includes(id));
}

export async function favoritePlatforms(reader: Reader, ids: string[]) {
  const grouped = await Promise.all(ids.map(async (id) => {
    const stop = await getStop(reader, id);
    return stop ? (await platforms(reader, stop)).map((platform) => platform.id) : [];
  }));
  return [...new Set([...ids, ...grouped.flat()])];
}

export function trafficCandidates(feed: Feed | undefined, prefs: Preferences, now: number) {
  if (prefs.traffic === 'off' || !isFresh(feed, 'alert', now)) return [];
  return getNotices(feed).filter((notice) => {
    if (prefs.traffic === 'favorites' && !affectsFavorites(notice, prefs)) return false;
    const state = noticeState(notice, now);
    return state === 'active' || (state === 'upcoming' && notice.periods.some(({ start }) => start != null && start > now && start <= now + 86_400));
  }).sort((a, b) => Number(noticeState(a, now) !== 'active') - Number(noticeState(b, now) !== 'active'));
}

export function noticeFingerprint(notice: Notice) {
  const dates = notice.periods.flatMap(({ start }) => start ? [parisDate(start).toString()] : []).sort();
  return JSON.stringify([notice.title.trim().replace(/\s+/g, ' ').toLowerCase(), notice.category,
    [...notice.routes].sort(), [...notice.stops].sort(), dates[0] ?? null]);
}
