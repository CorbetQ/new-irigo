import { destinationKey } from './destination';
import type { Departure } from './network';

// Les variantes « via » partagent le même terminus. Une autre branche reste distincte.
export function departurePair([first, ...rest]: Departure[]) {
  if (!first) return {};
  const terminal = destinationKey(first.headsign);
  const local = rest.filter(item => item.stopName === first.stopName && item.trip !== first.trip && item.time >= first.time);
  const same = local.filter(item => item.route === first.route);
  const next = same.find(item => destinationKey(item.headsign) === terminal);
  const other = same.find(item => destinationKey(item.headsign) !== terminal) ??
    local.find(item => item.route !== first.route);
  return { next, other };
}

export function countdown(time: number, now: number) {
  const minutes = Math.ceil((time - now) / 60);
  return minutes > 0 ? `${minutes} min` : 'Imminent';
}
