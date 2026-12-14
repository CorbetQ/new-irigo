import { useEffect, useState } from 'react';
import { Animated, Keyboard, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Bell, House, Map, Route, SlidersHorizontal } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from './theme';
import { orb, OrbitText, useGlass } from './SatelliteUI';
import { usePressBounce } from './motion';

const icons = { index: House, lignes: Route, map: Map, infos: Bell, options: SlidersHorizontal };
type Item = { id: string; name: string; title: string; alerts?: number; testID?: string };
export const dockHeight = (bottom: number) => 65 + Math.max(22, bottom + 6);

function DockItem({ item, selected, narrow, onPress, onLongPress }: {
  item: Item; selected: boolean; narrow: boolean; onPress: () => void; onLongPress: () => void;
}) {
  const c = useColors();
  const bounce = usePressBounce();
  const Icon = icons[item.name as keyof typeof icons] ?? House;
  const color = selected ? c.actionInk : c.ink;
  return <Animated.View style={[{ flex: selected && !narrow ? 2.4 : 1, maxWidth: selected ? 120 : 50 }, bounce.style]}>
    <Pressable accessibilityRole="tab" testID={item.testID} accessibilityState={{ selected }}
      accessibilityLabel={item.alerts ? `${item.title}, ${item.alerts} alertes` : item.title}
      onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut} onPress={onPress} onLongPress={onLongPress}
      style={[styles.item, selected && { backgroundColor: c.action }]}>
      <Icon color={color} size={22} strokeWidth={2.35} />
      {selected && !narrow ? <OrbitText size={14} face="heavy" numberOfLines={1} adjustsFontSizeToFit
        style={{ color, flexShrink: 1 }}>{item.title}</OrbitText> : null}
      {!!item.alerts && <View style={[orb.dot, { borderColor: c.surface, backgroundColor: c.coral }]} />}
    </Pressable>
  </Animated.View>;
}

export function TabDock({ items, active, onPress, onLongPress }: {
  items: Item[]; active: number; onPress: (id: string) => void; onLongPress: (id: string) => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, fontScale } = useWindowDimensions();
  const glass = useGlass();
  const c = useColors();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setHidden(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHidden(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (hidden) return null;
  const narrow = width - insets.left - insets.right < 310 || fontScale > 1.35;
  return <View style={[styles.dock, orb.glass, glass, { bottom: dockHeight(insets.bottom) - 65,
    left: insets.left + 15, right: insets.right + 15, backgroundColor: c.dark ? '#302750F7' : '#FFFFFFE8' }]}>
    {items.map((item, index) => <DockItem key={item.id} item={item} selected={index === active} narrow={narrow}
      onPress={() => onPress(item.id)} onLongPress={() => onLongPress(item.id)} />)}
  </View>;
}

const styles = StyleSheet.create({
  dock: { position: 'absolute', zIndex: 5, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    height: 65, borderRadius: 34, paddingHorizontal: 9, maxWidth: 620, marginHorizontal: 'auto' },
  item: { height: 45, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRadius: 25 },
});
