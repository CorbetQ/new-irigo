import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { FollowProvider } from '../src/data/follow-state';
import { TransitProvider } from '../src/data/state';
import { useColors } from '../src/ui/theme';

function Navigation() {
  const c = useColors();
  return <>
    <StatusBar style={c.dark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg }, animation: 'slide_from_right' }} />
  </>;
}

export default function App() {
  return <TransitProvider><FollowProvider><Navigation /></FollowProvider></TransitProvider>;
}
