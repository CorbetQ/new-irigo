import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { FollowProvider } from '../src/data/follow-state';
import { TransitProvider } from '../src/data/state';
import { useColors } from '../src/ui/theme';
import { MotionProvider, useReducedMotion } from '../src/ui/motion';

function Navigation() {
  const c = useColors();
  const reduced = useReducedMotion();
  return <>
    <StatusBar style={c.dark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: reduced ? 'none' : 'slide_from_right' }} />
  </>;
}

export default function App() {
  const [loaded, error] = useFonts({ MaineDisplay: require('../assets/fonts/BricolageGrotesque-ExtraBold.ttf') });
  if (!loaded && !error) return null;
  return <MotionProvider><TransitProvider><FollowProvider><Navigation /></FollowProvider></TransitProvider></MotionProvider>;
}
