import * as BackgroundTask from 'expo-background-task';
import * as Crypto from 'expo-crypto';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { claimTraffic, releaseTraffic } from './personal-store';
import { preferencesKey, readPreferences, type Preferences } from './preferences';
import { fetchFeed, isFresh, type Feed } from './realtime';
import { Storage, transitForFollow } from './storage';
import { nowSeconds } from './time';
import { favoritePlatforms, noticeFingerprint, trafficCandidates } from './traffic';

const TRAFFIC_TASK = 'maine-alertes-trafic-v1';
const TRAFFIC_CHANNEL = 'irigo-traffic';
export const LIVE_CHANNEL = 'maine-journey';

export async function notificationsAllowed(purpose?: 'traffic' | 'journey') {
  const state = await Notifications.getPermissionsAsync();
  const allowed = state.granted || state.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ||
    state.ios?.status === Notifications.IosAuthorizationStatus.EPHEMERAL;
  if (!allowed || Platform.OS !== 'android' || !purpose) return allowed;
  const channel = await Notifications.getNotificationChannelAsync(purpose === 'traffic' ? TRAFFIC_CHANNEL : LIVE_CHANNEL);
  return channel?.importance !== Notifications.AndroidImportance.NONE;
}

export async function allowNotifications(purpose: 'traffic' | 'journey') {
  if (Platform.OS === 'web') return false;
  if (Platform.OS === 'android') {
    const traffic = purpose === 'traffic';
    await Notifications.setNotificationChannelAsync(traffic ? TRAFFIC_CHANNEL : LIVE_CHANNEL, {
      name: traffic ? 'Infos trafic Irigo' : 'Suivi d’itinéraire',
      importance: traffic ? Notifications.AndroidImportance.DEFAULT : Notifications.AndroidImportance.LOW,
    });
  }
  if (!await notificationsAllowed()) await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
  return notificationsAllowed(purpose);
}

async function withPlatforms(prefs: Preferences) {
  if (prefs.traffic !== 'favorites' || !prefs.stops.length) return prefs;
  try { return { ...prefs, stops: await favoritePlatforms((await transitForFollow()).reader, prefs.stops) }; }
  catch { return prefs; }
}

export async function sendTrafficAlerts(feed: Feed | undefined, prefs: Preferences) {
  const now = nowSeconds();
  if (prefs.traffic === 'off' || Platform.OS === 'web' || !isFresh(feed, 'alert', now) || !await notificationsAllowed('traffic')) return;
  const candidates = trafficCandidates(feed, await withPlatforms(prefs), now);
  if (!candidates.length) return;
  const items = await Promise.all(candidates.map(async (notice) => ({ notice,
    key: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, noticeFingerprint(notice)),
  })));
  const byKey = new Map(items.map(({ notice, key }) => [key, notice]));
  const claimed = await claimTraffic([...byKey.keys()], now);
  if (!claimed.length) return;
  try {
    const latest = readPreferences(await Storage.getItem(preferencesKey));
    if (latest.traffic !== prefs.traffic) {
      await releaseTraffic(claimed);
      return;
    }
    const target = JSON.stringify([latest.lines, latest.stops]) === JSON.stringify([prefs.lines, prefs.stops]) ? null : await withPlatforms(latest);
    const eligible = target ? new Set(trafficCandidates(feed, target, now).map(noticeFingerprint)) : null;
    const keys = eligible ? claimed.filter((key) => eligible.has(noticeFingerprint(byKey.get(key)!))) : claimed;
    await releaseTraffic(claimed.filter((key) => !keys.includes(key)));
    if (!keys.length) return;
    const first = byKey.get(keys[0])!;
    await Notifications.scheduleNotificationAsync({
      content: {
        title: keys.length > 1 ? `${keys.length} nouvelles infos trafic Irigo` : first.title.slice(0, 130),
        body: keys.length > 1 ? first.title.slice(0, 180) : (first.description || first.category).slice(0, 230),
        data: { kind: 'traffic' },
      },
      trigger: Platform.OS === 'android' ? { channelId: TRAFFIC_CHANNEL } : null,
    });
  } catch (error) {
    await releaseTraffic(claimed);
    throw error;
  }
}

async function configureRefresh(enabled: boolean) {
  if (Platform.OS === 'web' || !await TaskManager.isAvailableAsync()) return false;
  const running = await TaskManager.isTaskRegisteredAsync(TRAFFIC_TASK);
  if (!enabled) {
    if (running) await BackgroundTask.unregisterTaskAsync(TRAFFIC_TASK);
    return false;
  }
  if (await BackgroundTask.getStatusAsync() !== BackgroundTask.BackgroundTaskStatus.Available) return false;
  if (!running) await BackgroundTask.registerTaskAsync(TRAFFIC_TASK, { minimumInterval: 15 });
  return true;
}

let registration = Promise.resolve();
export function setTrafficRefresh(enabled: boolean) {
  const result = registration.then(() => configureRefresh(enabled));
  registration = result.then(() => {}, () => {});
  return result;
}

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({ handleNotification: async () => ({
    shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false,
  }) });
  TaskManager.defineTask(TRAFFIC_TASK, async () => {
    try {
      const prefs = readPreferences(await Storage.getItem(preferencesKey));
      if (prefs.traffic !== 'off' && await notificationsAllowed('traffic')) {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 8_000);
        try { await sendTrafficAlerts(await fetchFeed('alert', controller.signal), prefs); }
        finally { clearTimeout(timeout); }
      }
      return BackgroundTask.BackgroundTaskResult.Success;
    } catch { return BackgroundTask.BackgroundTaskResult.Failed; }
  });
}
