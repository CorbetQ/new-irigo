import { Animated, Pressable, StyleSheet, Text, View, type TextProps, type StyleProp, type ViewStyle } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { useColors } from './theme';
import { usePressBounce } from './motion';

export function OrbitText({ face = 'body', size = 17, style, ...props }: TextProps & {
  face?: 'body' | 'heavy' | 'display'; size?: number;
}) {
  const c = useColors();
  const display = face === 'display';
  return <Text {...props} style={[{
    color: c.ink, fontSize: size, includeFontPadding: false,
    fontFamily: display ? 'ArchivoBlack' : face === 'heavy' ? 'NunitoBlack' : 'NunitoExtraBold',
    letterSpacing: display ? -size * .055 : face === 'heavy' ? -size * .028 : 0,
  }, style]} />;
}

export function useGlass() {
  const c = useColors();
  return { backgroundColor: c.dark ? '#302750E6' : '#FFFFFFAC', borderColor: c.dark ? '#FFFFFF42' : '#FFFFFFCA' };
}

export function OrbButton({ icon: Icon, title, onPress, plain, dot }: {
  icon: LucideIcon; title: string; onPress: () => void; plain?: boolean; dot?: boolean;
}) {
  const c = useColors();
  const glass = useGlass();
  const bounce = usePressBounce();
  return <Animated.View style={bounce.style}>
    <Pressable onPress={onPress} onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut}
      accessibilityRole="button" accessibilityLabel={title} style={[orb.circle, !plain && [orb.glass, glass]]}>
      <Icon color={c.ink} size={22} strokeWidth={plain ? 2.7 : 2.1} />
      {dot && <View style={[orb.dot, { backgroundColor: c.coral, borderColor: c.surface }]} />}
    </Pressable>
  </Animated.View>;
}

export function OrbitAction({ title, icon: Icon, leading: Leading, onPress, style }: {
  title: string; leading?: LucideIcon; icon: LucideIcon; onPress: () => void; style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const bounce = usePressBounce();
  return <Animated.View style={[style, bounce.style]}>
    <Pressable onPress={onPress} onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut} accessibilityRole="button"
      accessibilityLabel={title} style={[orb.row, orb.action, { backgroundColor: c.action }]}>
      {Leading && <Leading size={22} strokeWidth={2} color={c.actionInk} />}
      <OrbitText face="heavy" size={18} style={{ color: c.actionInk, flex: 1 }}>{title}</OrbitText>
      <Icon size={22} strokeWidth={2.2} color={c.actionInk} />
    </Pressable>
  </Animated.View>;
}

export const orb = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62 },
  glass: { borderWidth: 1.5, borderRadius: 30, shadowColor: '#463C8C', shadowOffset: { width: 0, height: 7 }, shadowOpacity: .07, shadowRadius: 15 },
  circle: { width: 44, height: 44, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  dot: { position: 'absolute', top: 4, right: 4, width: 11, height: 11, borderWidth: 1.5, borderRadius: 6 },
  action: { paddingHorizontal: 21, paddingVertical: 13, minHeight: 57, borderRadius: 34,
    shadowColor: '#3F41D5', shadowOffset: { width: 0, height: 5 }, shadowRadius: 12, shadowOpacity: .18 },
  grow: { flex: 1, minWidth: 0 },
  divider: { borderTopWidth: 1, borderTopColor: '#786C9C40' },
});
