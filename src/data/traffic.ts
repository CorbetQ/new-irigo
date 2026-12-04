import { getStop, platforms, type Reader } from './network';
import { displayLineIds, timetableLine } from './line-five';
import { lineItineraries } from './itineraries';
import { getNotices, isFresh, noticeState, type Feed, type Notice } from './realtime';
import type { Preferences, TrafficRule } from './preferences';
import { clock, parisDate } from './time';

type TrafficDirection = { route: string; directions: Set<number>; stops: Set<string>; trips: Set<string> };

export async function trafficDirections(reader: Reader, rules: TrafficRule[]) {
  const choices = await Promise.all([...new Set(rules.map((rule) => rule.route))].map(async (route) =>
    [route, await lineItineraries(reader, route)] as const));
  const itineraries = new Map(choices);
  return new Map(rules.map((rule): [TrafficRule, TrafficDirection] => {
    const selected = itineraries.get(rule.route)?.filter((item) => !rule.direction || item.id === rule.direction) ?? [];
    return [rule, { route: timetableLine(rule.route).route ?? rule.route,
      directions: new Set(selected.flatMap((item) => item.patterns.flatMap(({ direction }) => direction ?? []))),
      stops: new Set(selected.flatMap((item) => item.stops.map(({ id }) => id))),
      trips: new Set(selected.flatMap((item) => [...item.tripIds])) }];
  }));
}

export function trafficWindow(rule: TrafficRule, now: number) {
  const time = clock(now);
  const today = parisDate(now).dayOfWeek;
  if (rule.from === rule.to) return rule.days.includes(today);
  if (rule.from < rule.to) return rule.days.includes(today) && time >= rule.from && time < rule.to;
  return (time >= rule.from && rule.days.includes(today)) || (time < rule.to && rule.days.includes(today === 1 ? 7 : today - 1));
}

function ruleMatches(notice: Notice, rule: TrafficRule, direction?: TrafficDirection) {
  if (notice.general) return true;
  const route = direction?.route ?? timetableLine(rule.route).route;
  if (!notice.selectors?.length) return route != null && notice.routes.includes(route);
  return notice.selectors.some((selector) => {
    const line = selector.routeId ?? selector.trip?.routeId;
    const trip = selector.trip?.tripId;
    const way = selector.directionId ?? selector.trip?.directionId;
    if (line && line !== route) return false;
    if (trip && !direction?.trips.has(trip)) return false;
    if (selector.stopId && !direction?.stops.has(selector.stopId)) return false;
    if (way !== undefined && direction?.directions.size && !direction.directions.has(way)) return false;
    return !!(line || trip || selector.stopId);
  });
}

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

export function trafficCandidates(feed: Feed | undefined, prefs: Preferences, now: number, directions?: Map<TrafficRule, TrafficDirection>) {
  if (prefs.traffic === 'off' || !isFresh(feed, 'alert', now)) return [];
  return getNotices(feed).filter((notice) => {
    if (prefs.traffic === 'favorites' && !affectsFavorites(notice, prefs)) return false;
    if (prefs.traffic === 'custom' && !prefs.trafficRules?.some((rule) =>
      trafficWindow(rule, now) && ruleMatches(notice, rule, directions?.get(rule)))) return false;
    const state = noticeState(notice, now);
    return state === 'active' || (state === 'upcoming' && notice.periods.some(({ start }) => start != null && start > now && start <= now + 86_400));
  }).sort((a, b) => Number(noticeState(a, now) !== 'active') - Number(noticeState(b, now) !== 'active'));
}

export function noticeFingerprint(notice: Notice) {
  const dates = notice.periods.flatMap(({ start }) => start ? [parisDate(start).toString()] : []).sort();
  return JSON.stringify([notice.title.trim().replace(/\s+/g, ' ').toLowerCase(), notice.category,
    [...notice.routes].sort(), [...notice.stops].sort(), dates[0] ?? null]);
}
