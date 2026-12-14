import { Tabs } from 'expo-router';
import { useTransit } from '../../src/data/state';
import { isFresh, noticeState } from '../../src/data/realtime';
import { useColors } from '../../src/ui/theme';
import { TabDock } from '../../src/ui/TabDock';

export default function TabNavigation() {
  const c = useColors();
  const { live, notices, now } = useTransit();
  const alerts = isFresh(live.alert, 'alert', now) ? notices.filter(item => noticeState(item, now) === 'active').length : 0;
  return <Tabs backBehavior="history" screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.bg } }}
    tabBar={({ state, descriptors, emitter, navigateToTab }) => <TabDock active={state.index}
      items={state.routes.map(({ key, name }) => ({
        id: key, name, title: descriptors[key].options.title ?? name, testID: descriptors[key].options.tabBarButtonTestID,
        alerts: name === 'infos' ? alerts : undefined,
      }))}
      onPress={target => {
        const event = emitter.emit({ type: 'tabPress', target, canPreventDefault: true });
        if (state.routes[state.index].key !== target && !event.defaultPrevented) navigateToTab(target);
      }}
      onLongPress={target => emitter.emit({ type: 'tabLongPress', target })} />}>
    <Tabs.Screen name="index" options={{ title: 'Accueil', tabBarButtonTestID: 'tab-home' }} />
    <Tabs.Screen name="lignes" options={{ title: 'Lignes', tabBarButtonTestID: 'tab-lines' }} />
    <Tabs.Screen name="map" options={{ title: 'Carte', tabBarButtonTestID: 'tab-map' }} />
    <Tabs.Screen name="infos" options={{ title: 'Infos', tabBarButtonTestID: 'tab-info' }} />
    <Tabs.Screen name="options" options={{ title: 'Options', tabBarButtonTestID: 'tab-options' }} />
  </Tabs>;
}
