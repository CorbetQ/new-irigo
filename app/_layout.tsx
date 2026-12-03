import { router, Stack, useRootNavigationState } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { FollowProvider } from '../src/data/follow-state';
import { TransitProvider } from '../src/data/state';
import { PlacesProvider } from '../src/data/places-state';
import { LiveBoardsProvider } from '../src/data/live-board-state';
import { useColors } from '../src/ui/theme';
import { MotionProvider, useReducedMotion } from '../src/ui/motion';

function Navigation() {
  const c = useColors();
  const reduced = useReducedMotion();
  const ready = !!useRootNavigationState()?.key;
  const opened = useRef('');
  useEffect(() => {
    if (!ready || Platform.OS === 'web') return;
    function open(response: Notifications.NotificationResponse | null) {
      const request = response?.notification.request;
      const kind = request?.content.data?.kind;
      if (!request || (kind !== 'traffic' && kind !== 'board')) return;
      const delivery = `${request.identifier}:${response.notification.date}`;
      if (delivery === opened.current) return;
      opened.current = delivery;
      router.navigate(kind === 'board' ? '/live-boards' : '/infos');
      void Notifications.clearLastNotificationResponseAsync().catch(() => {});
    }
    const sub = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    return () => sub.remove();
  }, [ready]);
  return <>
    <StatusBar style={c.dark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: reduced ? 'none' : 'slide_from_right' }} />
  </>;
}

export default function App() {
  const [loaded, error] = useFonts({ MaineDisplay: require('../assets/fonts/BricolageGrotesque-ExtraBold.ttf') });
  if (!loaded && !error) return null;
  return <MotionProvider><TransitProvider><PlacesProvider><FollowProvider>
    <LiveBoardsProvider><Navigation /></LiveBoardsProvider>
  </FollowProvider></PlacesProvider></TransitProvider></MotionProvider>;
}
