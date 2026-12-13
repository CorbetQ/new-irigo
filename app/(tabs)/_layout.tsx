import { Tabs } from 'expo-router';
import { House, Map, Route, Settings2, Megaphone } from 'lucide-react-native';
import { StyleSheet } from 'react-native';
import { useTransit } from '../../src/data/state';
import { isFresh, noticeState } from '../../src/data/realtime';
import { stroke, useColors } from '../../src/ui/theme';
import { BounceIn, useReducedMotion } from '../../src/ui/motion';

function TabIcon({ icon: Icon, focused, fill }: { icon: typeof House; focused: boolean; fill: string }) {
  const c = useColors();
  const reduced = useReducedMotion();
  return <BounceIn identity={fill} reduced={reduced || !focused} style={[styles.icon, { backgroundColor: focused ? fill : 'transparent' }]}>
    <Icon size={20} color={focused ? c.actionInk : c.muted} strokeWidth={focused ? stroke.activeIcon : stroke.icon} />
  </BounceIn>;
}

export default function TabNavigation() {
  const c = useColors();
  const { live, notices, now } = useTransit();
  const alerts = isFresh(live.alert, 'alert', now) ? notices.filter((item) => noticeState(item, now) === 'active').length : 0;
  const tab = (icon: typeof House, fill: string) => ({ focused }: { focused: boolean }) => <TabIcon icon={icon} focused={focused} fill={fill} />;
  return <Tabs backBehavior="history" screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: c.ink,
    tabBarHideOnKeyboard: true,
    tabBarBadgeStyle: { backgroundColor: c.coral, color: c.popInk, fontSize: 11, fontWeight: '800' },
    tabBarInactiveTintColor: c.muted,
    tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: stroke.border, paddingTop: 4, minHeight: 65 },
    tabBarLabelStyle: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
    sceneStyle: { backgroundColor: c.bg },
  }}>
    <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: tab(House, c.action), tabBarButtonTestID: 'tab-home' }} />
    <Tabs.Screen name="lignes" options={{ title: 'Lignes', tabBarIcon: tab(Route, c.action), tabBarButtonTestID: 'tab-lines' }} />
    <Tabs.Screen name="map" options={{ title: 'Carte', tabBarIcon: tab(Map, c.action), tabBarButtonTestID: 'tab-map' }} />
    <Tabs.Screen name="infos" options={{ title: 'Infos', tabBarBadge: alerts || undefined, tabBarIcon: tab(Megaphone, c.action), tabBarButtonTestID: 'tab-info' }} />
    <Tabs.Screen name="options" options={{ title: 'Options', tabBarIcon: tab(Settings2, c.action), tabBarButtonTestID: 'tab-options' }} />
  </Tabs>;
}

const styles = StyleSheet.create({
  icon: { width: 49, height: 28, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
});
