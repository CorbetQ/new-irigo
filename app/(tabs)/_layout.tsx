import { Tabs } from 'expo-router';
import { House, Route, Settings2, Megaphone } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { stroke, useColors } from '../../src/ui/theme';

export default function TabNavigation() {
  const c = useColors();
  const tab = (Icon: typeof House) => ({ focused }: { focused: boolean }) =>
    <View style={[styles.icon, { backgroundColor: focused ? c.lime : 'transparent' }]}><Icon size={20} color={focused ? c.limeInk : c.muted} strokeWidth={focused ? stroke.activeIcon : stroke.icon} /></View>;
  return <Tabs screenOptions={{
    headerShown: false,
    tabBarActiveTintColor: c.primary,
    tabBarInactiveTintColor: c.muted,
    tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, borderTopWidth: stroke.border, paddingTop: 4, minHeight: 65 },
    tabBarLabelStyle: { fontSize: 12, fontWeight: '700', marginBottom: 5 },
    sceneStyle: { backgroundColor: c.bg },
  }}>
    <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarIcon: tab(House), tabBarButtonTestID: 'tab-home' }} />
    <Tabs.Screen name="lignes" options={{ title: 'Lignes', tabBarIcon: tab(Route), tabBarButtonTestID: 'tab-lines' }} />
    <Tabs.Screen name="infos" options={{ title: 'Infos', tabBarIcon: tab(Megaphone), tabBarButtonTestID: 'tab-info' }} />
    <Tabs.Screen name="options" options={{ title: 'Options', tabBarIcon: tab(Settings2), tabBarButtonTestID: 'tab-options' }} />
  </Tabs>;
}

const styles = StyleSheet.create({
  icon: { width: 52, height: 27, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
});
