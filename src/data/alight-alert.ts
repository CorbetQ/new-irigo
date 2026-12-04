import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { Platform, Vibration } from 'react-native';
import { activeFollow, claimTraffic, releaseTraffic } from './personal-store';
import type { FollowSession } from './personal';
import type { AlightAlert } from './preferences';
import { nowSeconds } from './time';

const channel = 'maine-alight';

export async function alightAlert(session: FollowSession, stop: string, mode: AlightAlert, background = false) {
  if (mode === 'off' || Platform.OS === 'web') return;
  if (background && !(await Notifications.getPermissionsAsync()).granted) return;
  const current = await activeFollow();
  if (session.id !== current?.id || session.index !== current.index) return;
  const key = `alight/${session.id}/${session.index}`;
  if (!(await claimTraffic([key], nowSeconds())).length) return;
  try {
    const phrase = `Descends au prochain arrêt, ${stop}.`;
    if (background) {
      if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync(channel, {
        name: 'Rappel de descente', importance: Notifications.AndroidImportance.HIGH, vibrationPattern: [0, 300, 180, 400],
      });
      await Notifications.scheduleNotificationAsync({
        content: { title: 'Descends au prochain arrêt', body: stop, sound: 'default', data: { kind: 'alight' } },
        trigger: Platform.OS === 'android' ? { channelId: channel } : null,
      });
    } else if (mode === 'voice') {
      Speech.speak(phrase, { language: 'fr-FR' });
    } else {
      Vibration.vibrate([0, 300, 180, 400]);
    }
  } catch (error) {
    await releaseTraffic([key]);
    throw error;
  }
}
