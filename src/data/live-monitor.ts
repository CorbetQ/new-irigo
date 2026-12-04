import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { AppState, Platform } from 'react-native';
import { progressFromLocation } from './follow-progress';
import { alightAlert } from './alight-alert';
import { journeyLiveCard, journeyLiveExpiry } from './journey-live-card';
import { dismissLiveJourney, presentLiveJourney } from './native-journey-live';
import { ridingPosition, stagesFor, type LocationPair } from './navigation';
import { rideVisits, type Reader } from './network';
import { activeFollow, changeFollow } from './personal-store';
import type { FollowSession } from './personal';
import { fetchFeed, type LiveData } from './realtime';
import { Storage, transitForFollow } from './storage';
import { preferencesKey, readPreferences } from './preferences';
import { nowSeconds } from './time';
import { oneStopBefore } from './trip-timing';

const LOCATION_TASK = 'maine-suivi-localisation-v1';
let surfaceTail: Promise<unknown> = Promise.resolve();
let lastCard: { id: string; key: string; at: number } | undefined;
let positions: { id: string; pair: LocationPair } | undefined;
let feeds: LiveData = {};
let lastFeedCheck = 0;

function surface<T>(work: () => Promise<T>) {
  const result = surfaceTail.then(work);
  surfaceTail = result.catch(() => {});
  return result;
}

export function publishLive(session: FollowSession, reader: Reader | undefined, live: LiveData, start = false) {
  return surface(async () => {
    const now = nowSeconds();
    const card = await journeyLiveCard(session, reader, live, now);
    const current = await activeFollow();
    if (!card || current?.id !== session.id || current.revision !== session.revision || current.liveMode === 'off') return false;
    const { updatedAt: _, ...content } = card;
    const key = JSON.stringify(content);
    if (!start && lastCard?.id === session.id && lastCard.key === key && now - lastCard.at < 55) return true;
    const shown = await presentLiveJourney(card, start);
    if (shown) lastCard = { id: session.id, key, at: now };
    return shown;
  });
}

export async function stopBackgroundLocation() {
  positions = undefined;
  if (Platform.OS !== 'web' && await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}

export const stopLiveIfOff = () => surface(async () => {
  const current = await activeFollow();
  if (current && current.liveMode !== 'off') return;
  lastCard = undefined;
  await Promise.allSettled([stopBackgroundLocation(), dismissLiveJourney()]);
});

export async function enableBackgroundLocation() {
  if (Platform.OS === 'web' || !await TaskManager.isAvailableAsync() || !await Location.hasServicesEnabledAsync()) return 'unavailable';
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return 'permission';
  // Android starts a location foreground service from the visible screen. iOS may relaunch the trip task only with Always access.
  if (Platform.OS === 'ios' && !(await Location.requestBackgroundPermissionsAsync()).granted) return 'permission';
  if (!await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.High,
      distanceInterval: 0,
      timeInterval: 5_000,
      activityType: Location.ActivityType.OtherNavigation,
      pausesUpdatesAutomatically: false,
      showsBackgroundLocationIndicator: true,
      foregroundService: {
        notificationTitle: 'Maine en route', notificationBody: 'Le suivi utilise la position pendant ce trajet.',
        notificationColor: '#6224B9', killServiceOnDestroy: true,
      },
    });
  }
  return 'enabled';
}

async function refreshLiveFeeds(now: number) {
  if (now - lastFeedCheck >= 30) {
    lastFeedCheck = now;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6_000);
    try {
      await Promise.allSettled((['trip', 'vehicle'] as const).map(async (kind) => {
        const feed = await fetchFeed(kind, controller.signal);
        feeds = { ...feeds, [kind]: feed };
      }));
    } finally { clearTimeout(timeout); }
  }
  return feeds;
}

if (Platform.OS !== 'web') TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations.length) return;
  try {
    const session = await activeFollow();
    if (!session || session.liveMode === 'off') { await stopLiveIfOff(); return; }
    if (session.liveMode !== 'background') return;
    const now = nowSeconds();
    if (now >= journeyLiveExpiry(session)) {
      await changeFollow((current) => current?.id === session.id ? { ...current, liveMode: 'off' } : current);
      await stopLiveIfOff();
      return;
    }
    let pair = positions?.id === session.id ? positions.pair : undefined;
    for (const { coords, timestamp } of [...data.locations].sort((a, b) => a.timestamp - b.timestamp)) {
      const current = { lat: coords.latitude, lon: coords.longitude, accuracy: coords.accuracy ?? Infinity, epoch: timestamp / 1000 };
      if (!pair || current.epoch > pair.current.epoch) pair = { current, previous: pair?.current };
    }
    if (!pair) return;
    positions = { id: session.id, pair };
    if (AppState.currentState === 'active') return;
    const [network, live] = await Promise.all([transitForFollow(session.timetableName), refreshLiveFeeds(now)]);
    const next = await progressFromLocation(session, network.reader, live, pair, nowSeconds());
    if ((AppState.currentState as string) === 'active') return;
    const current = next === session ? session : await changeFollow((saved) =>
      saved?.id === session.id && saved.revision === session.revision ? next : saved);
    if (current?.id !== session.id) return;
    if (current.liveMode === 'off') await stopLiveIfOff();
    else {
      await publishLive(current, network.reader, live);
      const step = stagesFor(current.journey)[current.index];
      if (step?.kind !== 'ride') return;
      const mode = readPreferences(await Storage.getItem(preferencesKey)).alight;
      if (!mode || mode === 'off') return;
      const { leg } = step;
      const visits = await rideVisits(network.reader, leg.tripId, leg.boardSeq, leg.alightSeq, leg.epoch, leg.date, now, live.trip);
      const index = current.rideOverride ?? ridingPosition(leg, visits, now, live.vehicle, current.rideObservation).index;
      if (now >= leg.departure - 30 && oneStopBefore(visits, index, leg.alightSeq)) await alightAlert(current, leg.to, mode, true);
    }
  } catch { /* The previous live card stays available until its stale date. */ }
});
