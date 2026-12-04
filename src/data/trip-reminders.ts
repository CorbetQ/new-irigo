import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { dropTripPlan, tripPlan, tripPlans, writeTripPlan } from './personal-store';
import { removeTripMap } from './offline-map';
import { departureReminder } from './trip-timing';
import type { Feed } from './realtime';
import { clock, nowSeconds } from './time';
import type { TripPlan } from './trip-plan';

const channel = 'maine-departure';
let tail: Promise<unknown> = Promise.resolve();
const serial = <T>(work: () => Promise<T>) => {
  const next = tail.then(work);
  tail = next.catch(() => {});
  return next;
};

function cancel(notification?: string) {
  return notification ? Notifications.cancelScheduledNotificationAsync(notification) : Promise.resolve();
}

async function schedule(plan: TripPlan, margin: number, at: number) {
  const notification = await Notifications.scheduleNotificationAsync({
    content: {
      title: 'C’est le moment de partir',
      body: `En route vers ${plan.destination.name} · ${margin ? `${margin} min de marge` : 'Départ immédiat'}`,
      sound: 'default', data: { kind: 'trip-reminder', id: plan.id },
    },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(at * 1000),
      channelId: Platform.OS === 'android' ? channel : undefined },
  });
  const next = { ...plan, reminder: { notification, at, margin } };
  try { await writeTripPlan(next); }
  catch (error) { await cancel(notification); throw error; }
  await cancel(plan.reminder?.notification).catch(() => {});
  return next;
}

export function addTripReminder(plan: TripPlan, margin: number, feed?: Feed) {
  return serial(async () => {
    if (Platform.OS === 'web') throw new Error('Les rappels sont disponibles dans l’application.');
    if (Platform.OS === 'android') {
      const settings = await Notifications.setNotificationChannelAsync(channel, {
        name: 'Rappels de départ', importance: Notifications.AndroidImportance.HIGH,
      });
      if (settings?.importance === Notifications.AndroidImportance.NONE) throw new Error('Active les rappels de départ dans les réglages du téléphone.');
    }
    const permission = await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
    if (!permission.granted && permission.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
      throw new Error('Autorise les notifications dans les réglages du téléphone.');
    }
    const current = await tripPlan(plan.id) ?? plan;
    const now = nowSeconds();
    const timing = departureReminder(current.journey, margin, feed, now);
    if (timing.skipped) throw new Error('Le départ prévu a été supprimé.');
    if (timing.leaveAt <= now + 5) throw new Error('L’heure du rappel est passée. Choisis un trajet plus tard ou une marge plus courte.');
    return schedule(current, margin, timing.leaveAt);
  });
}

export function updateTripReminders(feed: Feed | undefined, now: number) {
  if (Platform.OS === 'web' || !feed) return Promise.resolve();
  return serial(async () => {
    for (const plan of await tripPlans()) {
      if (!plan.reminder || plan.reminder.at <= now + 15 || plan.reminder.cancelled) continue;
      const timing = departureReminder(plan.journey, plan.reminder.margin, feed, now);
      if (!timing.live) continue;
      if (timing.skipped) {
        await cancel(plan.reminder.notification).catch(() => {});
        await writeTripPlan({ ...plan, reminder: { ...plan.reminder, cancelled: true } });
        await Notifications.scheduleNotificationAsync({
          content: { title: 'Départ supprimé', body: `Vérifie ton trajet vers ${plan.destination.name}.`,
            data: { kind: 'trip-reminder', id: plan.id } },
          trigger: Platform.OS === 'android' ? { channelId: channel } : null,
        });
      } else if (Math.abs(timing.leaveAt - plan.reminder.at) >= 45) {
        await schedule(plan, plan.reminder.margin, Math.max(now + 5, timing.leaveAt));
      }
    }
  });
}

export const reminderLabel = (plan: TripPlan, now: number) => plan.reminder?.cancelled ? 'Départ supprimé' : plan.reminder
  ? `${plan.reminder.at > now ? 'Rappel à' : 'Rappel passé à'} ${clock(plan.reminder.at)}` : undefined;

export function deleteTripPlan(id: string) {
  return serial(async () => {
    const plan = await tripPlan(id);
    if (!plan) return;
    await cancel(plan.reminder?.notification);
    await removeTripMap(plan.map);
    await dropTripPlan(id);
  });
}

export function saveTripMap(plan: TripPlan) {
  return serial(async () => {
    const current = await tripPlan(plan.id);
    if (plan.map && !current) throw new Error('Le trajet a été retiré pendant le téléchargement.');
    const next = { ...plan, reminder: current?.reminder ?? plan.reminder };
    await writeTripPlan(next);
    return next;
  });
}
