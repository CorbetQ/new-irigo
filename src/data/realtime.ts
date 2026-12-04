import { Root } from 'protobufjs/light';
import descriptor from './gtfs-realtime-schema.json';
import { timetableLine } from './line-five';

export const endpoints = {
  trip: 'https://ara-api.enroute.mobi/irigo/gtfs/trip-updates',
  alert: 'https://notify.ratpdev.com/api/networks/RD%20ANGERS/alerts/gtfsrt',
  vehicle: 'https://ara-api.enroute.mobi/irigo/gtfs/vehicle-positions',
} as const;

type FeedKind = keyof typeof endpoints;
type Descriptor = { tripId?: string; startDate?: string; routeId?: string; directionId?: number; scheduleRelationship?: number };
type StopTimeEvent = { time?: number; delay?: number };
type Update = {
  trip: Descriptor; timestamp?: number; delay?: number;
  stopTimeUpdate?: {
    stopSequence?: number; stopId?: string; arrival?: StopTimeEvent; departure?: StopTimeEvent; scheduleRelationship?: number;
  }[];
};
type Translation = { translation?: { text: string; language?: string }[] };
export type Selector = { routeId?: string; stopId?: string; directionId?: number; trip?: Descriptor };
type Vehicle = {
  trip?: Descriptor; vehicle?: { id?: string; label?: string }; timestamp?: number;
  stopId?: string; currentStopSequence?: number; currentStatus?: number;
  position?: { latitude: number; longitude: number; bearing?: number };
};
type Alert = {
  activePeriod?: { start?: number; end?: number }[]; informedEntity?: Selector[]; cause?: number;
  headerText?: Translation; descriptionText?: Translation; url?: Translation;
};

export type Feed = {
  header: { timestamp?: number };
  entity?: { id: string; tripUpdate?: Update; vehicle?: Vehicle; alert?: Alert; isDeleted?: boolean }[];
  receivedAt: number;
};
export type LiveData = Partial<Record<FeedKind, Feed>>;
export type Notice = {
  id: string; title: string; description: string; url?: string;
  periods: { start?: number; end?: number }[];
  routes: string[]; stops: string[]; general: boolean; category: string; selectors?: Selector[];
};

const feedType = Root.fromJSON(descriptor).lookupType('transit_realtime.FeedMessage');
export const maxAge = { trip: 90, alert: 600, vehicle: 90 };

export function decodeFeed(bytes: Uint8Array, receivedAt: number): Feed {
  const message = feedType.toObject(feedType.decode(bytes), { longs: Number, enums: Number }) as Omit<Feed, 'receivedAt'>;
  if (!message.header || (message.entity?.some((item) => !item.id) ?? false)) {
    throw new Error('Flux Irigo non valide');
  }
  return { ...message, receivedAt };
}

export async function fetchFeed(kind: FeedKind, signal?: AbortSignal) {
  const response = await fetch(endpoints[kind], { signal, headers: { Accept: 'application/x-protobuf, application/octet-stream, */*' } });
  if (!response.ok) throw new Error(`Flux Irigo HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length > 10_000_000) throw new Error('Flux Irigo trop volumineux');
  return decodeFeed(bytes, Date.now() / 1000);
}

export function isFresh(feed: Feed | undefined, kind: FeedKind, now: number) {
  if (!feed?.header.timestamp) return false;
  const age = now - feed.header.timestamp;
  return age >= -90 && age <= maxAge[kind] && now - feed.receivedAt <= maxAge[kind];
}

export type Prediction = { scheduled: number; time: number; live: boolean; skipped: boolean };

export function predictions(feed: Feed | undefined, now: number) {
  const updates = new Map<string, Update[]>();
  if (isFresh(feed, 'trip', now)) {
    for (const entity of feed?.entity ?? []) {
      const update = entity.tripUpdate;
      const trip = update?.trip?.tripId;
      if (!entity.isDeleted && update && trip && (!update.timestamp || Math.abs(now - update.timestamp) <= maxAge.trip)) {
        const previous = updates.get(trip) ?? [];
        previous.push(update);
        updates.set(trip, previous);
      }
    }
  }

  return (trip: string, date: string, seq: number, stop: string, scheduled: number, kind: 'arrival' | 'departure'): Prediction => {
    const matches = updates.get(trip);
    const update = matches?.find((item) => item.trip.startDate === date)
      ?? matches?.find((item) => !item.trip.startDate && Math.abs(scheduled - now) <= 8 * 3600);
    const defaultTime = { scheduled, time: scheduled, live: false, skipped: false };
    if (!update) return defaultTime;
    if ([3, 7].includes(update.trip.scheduleRelationship ?? 0)) return { ...defaultTime, live: true, skipped: true };
    const exact = update.stopTimeUpdate?.find((item) =>
      item.stopSequence != null ? item.stopSequence === seq && (!item.stopId || item.stopId === stop) : item.stopId === stop);
    if (exact?.scheduleRelationship === 1) return { ...defaultTime, live: true, skipped: true };
    if (exact?.scheduleRelationship === 2) return defaultTime;
    const event = exact?.[kind] ?? exact?.[kind === 'arrival' ? 'departure' : 'arrival'];
    const delay = event?.delay ?? update.delay;
    const time = event?.time ?? (delay != null ? scheduled + delay : null);
    return time != null && Number.isFinite(time) && Math.abs(time - scheduled) <= 6 * 3600
      ? { scheduled, time, live: true, skipped: false }
      : defaultTime;
  };
}

function localized(value?: Translation) {
  const translations = value?.translation ?? [];
  return (translations.find((item) => item.language?.toLowerCase().startsWith('fr'))?.text ?? translations[0]?.text ?? '').trim();
}

function noticeCategory(cause: number | undefined, text: string) {
  if (cause === 3 || /\b(grève|mouvement social)\b/i.test(text)) return 'Mouvements sociaux';
  if (cause === 9 || cause === 10 || /\btravaux\b/i.test(text)) return 'Travaux';
  if (cause === 2 || cause === 4 || cause === 5 || cause === 8) return 'Incidents';
  return 'Autres perturbations';
}

export function getNotices(feed?: Feed): Notice[] {
  return (feed?.entity ?? []).flatMap(({ id, alert, isDeleted }) => {
    if (!alert || isDeleted) return [];
    const title = localized(alert.headerText) || 'Perturbation du réseau';
    const description = localized(alert.descriptionText);
    const url = localized(alert.url);
    const selectors = alert.informedEntity ?? [];
    const routes = [...new Set(selectors.flatMap((item) => item.routeId ?? item.trip?.routeId ?? []))];
    const stops = [...new Set(selectors.flatMap((item) => item.stopId ?? []))];
    return [{
      id, title, description, url: /^https:\/\//.test(url) ? url : undefined, periods: alert.activePeriod ?? [],
      routes, stops, general: !selectors.some((item) => item.routeId || item.stopId || item.trip?.tripId || item.trip?.routeId),
      category: noticeCategory(alert.cause, `${title} ${description}`), selectors,
    }];
  });
}

export function noticeState(notice: Notice, now: number) {
  if (!notice.periods.length || notice.periods.some((range) => (range.start ?? -Infinity) <= now && now < (range.end ?? Infinity))) {
    return 'active';
  }
  return notice.periods.some((range) => (range.start ?? -Infinity) > now) ? 'upcoming' : 'ended';
}

export function liveVehicles(feed: Feed | undefined, now: number, line?: string, tripIds?: ReadonlySet<string>) {
  if (!isFresh(feed, 'vehicle', now)) return [];
  const service = timetableLine(line);
  return (feed?.entity ?? []).flatMap(({ id, vehicle, isDeleted }) => {
    const p = vehicle?.position;
    if (!vehicle || !p || isDeleted || (service.route && vehicle.trip?.routeId !== service.route) ||
      (tripIds && !tripIds.has(vehicle.trip?.tripId ?? '')) ||
      (service.direction !== null && !tripIds && vehicle.trip?.directionId !== service.direction) ||
      (vehicle.timestamp && Math.abs(now - vehicle.timestamp) > maxAge.vehicle) ||
      !Number.isFinite(p.latitude) || !Number.isFinite(p.longitude) ||
      p.latitude < 47.15 || p.latitude > 47.8 || p.longitude < -1 || p.longitude > 0) return [];
    return [{ id, lat: p.latitude, lon: p.longitude, route: line ?? vehicle.trip?.routeId,
      trip: vehicle.trip?.tripId, date: vehicle.trip?.startDate, stop: vehicle.stopId,
      seq: vehicle.currentStopSequence, status: vehicle.currentStatus }];
  });
}

export function trackedVehicle(feed: Feed | undefined, trip: string, date: string, now: number) {
  if (!isFresh(feed, 'vehicle', now)) return;
  return feed?.entity?.find((entity) => {
    const vehicle = entity.vehicle;
    return !entity.isDeleted && vehicle?.trip?.tripId === trip &&
      (!vehicle.trip.startDate || vehicle.trip.startDate === date) &&
      (!vehicle.timestamp || Math.abs(now - vehicle.timestamp) <= maxAge.vehicle);
  })?.vehicle;
}
