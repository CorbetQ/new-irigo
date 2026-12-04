import { departureDestination } from './destination';
import { departures, getStop, platforms, routes } from './network';
import type { Feed } from './realtime';
import type { LocalNetwork } from './storage';
import { clock, compactDate, parisDate } from './time';

export type WidgetRow = { at: number; time: string; line: string; destination: string; live: boolean };
export type DepartureWidget = { stop: string; name: string; url: string; day: string; rows: WidgetRow[]; liveUntil: number };
export const emptyWidget: DepartureWidget = {
  stop: '', name: 'Prochains départs', url: 'maineenroute://widget-settings', day: '', rows: [], liveUntil: 0,
};

export async function departureWidget(network: LocalNetwork, id: string, feed: Feed | undefined, now: number): Promise<DepartureWidget> {
  const { reader, info } = network;
  const stop = await getStop(reader, id);
  if (!stop) return emptyWidget;
  const [bays, lines] = await Promise.all([platforms(reader, stop), routes(reader)]);
  const names = new Map(lines.map(({ id, name }) => [id, name]));
  const list = await departures(reader, info, bays.map(({ id }) => id), now, feed, undefined, 26, 180, now);
  const known = new Set<string>();
  const rows = list.flatMap(({ trip, date, time, route, headsign, live }) => {
    const key = `${trip}/${date}`;
    if (known.has(key)) return [];
    known.add(key);
    const day = parisDate(time);
    const prefix = day.equals(parisDate(now)) ? '' : `${day.day}/${day.month} · `;
    return [{ at: time, time: prefix + clock(time), line: names.get(route) ?? route,
      destination: departureDestination(headsign).name || stop.name, live }];
  });
  return { stop: id, name: stop.name, rows, url: `maineenroute://stop/${encodeURIComponent(id)}`,
    day: compactDate(parisDate(now)), liveUntil: (feed?.header.timestamp ?? 0) + 90 };
}

export function widgetTimeline(widget: DepartureWidget, now: number) {
  const future = widget.rows.filter((row) => row.at >= now);
  const timestamps = [...new Set([now, widget.liveUntil, ...future.flatMap(({ at }) => at + 1)])]
    .filter((time) => time >= now).sort((a, b) => a - b).slice(0, 60);
  return timestamps.map((time) => ({
    date: new Date(time * 1000),
    props: { ...widget, rows: future.filter(({ at }) => at >= time).slice(0, 5)
      .map((row) => ({ ...row, live: row.live && time < widget.liveUntil })) },
  }));
}
