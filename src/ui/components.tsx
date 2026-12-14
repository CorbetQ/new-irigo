import type { ReactNode } from 'react';
import { router } from 'expo-router';
import { ActivityIndicator, Animated, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type TextProps } from 'react-native';
import { dockHeight } from './TabDock';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft, ChevronRight, CircleAlert, Radio, Star, X, type LucideIcon } from 'lucide-react-native';
import { useTransit } from '../data/state';
import { lineTitle, type Departure, type Route } from '../data/network';
import { lineFiveDirection } from '../data/line-five';
import { departureDestination } from '../data/destination';
import { clock } from '../data/time';
import { displayFont, radius, spacing, stroke, useColors } from './theme';
import { badgeColors, contrast } from './palette';
import { SatelliteSky } from './SatelliteSky';
import { usePressBounce } from './motion';

type TextKind = 'title' | 'heading' | 'body' | 'small' | 'caption';
const typography = StyleSheet.create({
  title: { fontFamily: displayFont, fontSize: 37, letterSpacing: -1.45 },
  heading: { fontFamily: displayFont, fontSize: 23, letterSpacing: -.65 },
  body: { fontSize: 16, fontWeight: '700' },
  small: { fontSize: 14, fontWeight: '500' },
  caption: { fontSize: 12, fontWeight: '700' },
});

export function Type({ kind = 'body', muted, style, ...props }: TextProps & { kind?: TextKind; muted?: boolean }) {
  const colors = useColors();
  return <Text {...props} style={[typography[kind], { color: muted ? colors.muted : colors.ink }, style]} />;
}

export function Screen({ children, refresh = false, details = false, tabs = false, satellite = false, footer }: { children: ReactNode; refresh?: boolean; details?: boolean; tabs?: boolean; satellite?: boolean; footer?: ReactNode }) {
  const colors = useColors();
  const state = useTransit();
  const insets = useSafeAreaInsets();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={details ? ['top', 'left', 'right', 'bottom'] : ['top', 'left', 'right']}>
      {!details ? <SatelliteSky /> : null}
      <ScrollView
        contentContainerStyle={[styles.screen, satellite && { paddingHorizontal: 20, paddingTop: 0, gap: 0 },
          (tabs || satellite) && { paddingBottom: dockHeight(insets.bottom) + 24 }]}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="on-drag" automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"
        refreshControl={refresh ? <RefreshControl refreshing={state.refreshing} onRefresh={state.refresh} tintColor={colors.primary} colors={[colors.primary]} /> : undefined}
      >
        {children}
      </ScrollView>
      {footer ? <View style={[styles.footer, { backgroundColor: colors.bg, borderTopColor: colors.border }]}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function PageTitle({ title, subtitle, back, action }: { title: string; subtitle?: string; back?: boolean; action?: ReactNode }) {
  return (
    <View style={styles.pageTitle}>
      {back ? <IconButton icon={ArrowLeft} title="Revenir" onPress={() => router.canGoBack() ? router.back() : router.replace('/')} /> : null}
      <View style={styles.grow}>
        <Type kind="title" style={back ? styles.detailTitle : undefined} accessibilityRole="header">{title}</Type>
        {subtitle ? <Type kind="small" muted>{subtitle}</Type> : null}
      </View>
      {action}
    </View>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return <View style={styles.section}>
    <View style={styles.sectionTitle}><Type kind="heading" accessibilityRole="header" style={styles.grow}>{title}</Type>{action}</View>
    {children}
  </View>;
}

export function Card({ children }: { children: ReactNode }) {
  const colors = useColors();
  return <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>{children}</View>;
}

export function IconButton({ icon: Icon, title, onPress, selected = false }: { icon: LucideIcon; title: string; onPress: () => void; selected?: boolean }) {
  const c = useColors();
  const bounce = usePressBounce();
  return <Animated.View style={bounce.style}><Pressable
    accessibilityLabel={title} accessibilityRole="button" accessibilityState={selected ? { selected } : undefined}
    onPress={onPress} onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut}
    style={({ pressed }) => [styles.icon, { backgroundColor: selected ? c.action : c.sunken, borderColor: c.border, opacity: pressed ? .83 : 1 }]}
  ><Icon size={20} strokeWidth={stroke.icon} color={selected ? c.actionInk : c.ink} fill={selected && Icon === Star ? c.actionInk : 'none'} /></Pressable></Animated.View>;
}

export function Button({ icon: Icon, title, onPress, primary = false, disabled = false, trailing = false }: {
  icon?: LucideIcon; title: string; onPress: () => void; primary?: boolean; disabled?: boolean; trailing?: boolean;
}) {
  const c = useColors();
  const bounce = usePressBounce();
  const ink = primary ? c.actionInk : c.ink;
  return <Animated.View style={[styles.buttonContainer, bounce.style]}><Pressable accessibilityRole="button" accessibilityLabel={title}
    accessibilityState={{ disabled }} onPress={onPress} disabled={disabled}
    onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut}
    style={({ pressed }) => [styles.button, { backgroundColor: primary ? c.action : c.sunken, borderColor: primary ? c.action : c.border,
      opacity: disabled ? .5 : pressed ? .9 : 1 }]}>
    {Icon && !trailing ? <Icon size={19} strokeWidth={stroke.icon} color={ink} /> : null}
    <Type style={[styles.buttonTitle, { color: ink }]}>{title}</Type>
    {Icon && trailing ? <Icon size={20} strokeWidth={stroke.icon} color={ink} /> : null}
  </Pressable></Animated.View>;
}

export function Chip({ children, pressed, onPress, tone }: {
  children: string; pressed?: boolean; onPress?: () => void; tone?: 'live' | 'alert';
}) {
  const c = useColors();
  const color = pressed ? c.actionInk : tone === 'live' ? c.live : tone === 'alert' ? c.alert : c.muted;
  const backgroundColor = pressed ? c.action : tone === 'live' ? c.liveBg : tone === 'alert' ? c.alertBg : c.sunken;
  return onPress
    ? <Pressable accessibilityRole="button" accessibilityState={{ selected: !!pressed }}
        onPress={onPress} style={({ pressed: down }) => [styles.chip, { backgroundColor, minHeight: 44, opacity: down ? .72 : 1 }]}>
        <Type kind="small" style={{ color }}>{children}</Type>
      </Pressable>
    : <View style={[styles.chip, { backgroundColor }]}><Type kind="caption" style={{ color }}>{children}</Type></View>;
}

export function ChipRail({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ gap: 8, alignItems: 'center' }}>{children}</ScrollView>;
}

export function Badge({ line, fallback, compact = false, label, size }: { size?: number; line?: Route; fallback?: string; compact?: boolean; label?: string }) {
  const name = line?.name || lineFiveDirection(fallback)?.name || fallback || '–';
  const c = badgeColors(name, line?.color, line?.textColor, compact);
  const tram = line ? line.mode === 0 : /^[ABC]$/.test(name);
  const express = /^E\d+$/i.test(name);
  const shadow = contrast(c.backgroundColor, c.color) < (compact ? 4.5 : 3);
  return <View accessible accessibilityLabel={label || `Ligne ${name}`} style={[styles.badge, tram ? styles.tramBadge : styles.busBadge,
    compact && (tram ? styles.compactTram : styles.compactBus), { backgroundColor: c.backgroundColor }, c.outline && styles.whiteRim,
    size !== undefined && { minWidth: size, minHeight: size, paddingHorizontal: 3, paddingVertical: 1, borderRadius: tram ? 4 : size / 2 }]}>
    {c.outline ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.busBadge,
      compact && styles.compactOutline, styles.badgeOutline, { borderColor: c.outline }]} /> : null}
    {express ? <View style={[styles.expressBars, compact && styles.compactBars]}>
      {[1, 0, 1].map((long, index) => <View key={index} style={{ backgroundColor: c.color,
        width: compact ? (long ? 6 : 5) : (long ? 10 : 8), height: compact ? 1.4 : 2.2 }} />)}
    </View> : null}
    <Type style={[styles.badgeText, compact && styles.compactText, shadow && styles.badgeShadow,
      size !== undefined && { fontFamily: 'NunitoBlack', fontSize: Math.round(size * (name.length > 2 ? .4 : .56)), letterSpacing: 0 }, { color: c.color }]}>
      {express ? name.slice(1) : name}
    </Type>
  </View>;
}

export function Field({ icon: Icon, ...props }: TextInputProps & { icon?: LucideIcon }) {
  const c = useColors();
  return <View style={[styles.field, { backgroundColor: c.surface, borderColor: props.value ? c.primary : c.border }]}>
    {Icon ? <Icon color={c.muted} size={19} strokeWidth={stroke.icon} /> : null}
    <TextInput autoCorrect={false} returnKeyType="search" placeholderTextColor={c.muted} {...props} style={[styles.input, { color: c.ink }, props.style]} />
    {!!props.value && (!props.maxLength || props.maxLength > 5) && props.onChangeText && props.secureTextEntry !== true && props.editable !== false
      ? <Pressable accessibilityRole="button" accessibilityLabel={`Effacer · ${props.accessibilityLabel ?? props.placeholder ?? 'Saisie'}`}
          style={styles.clear} onPress={() => props.onChangeText?.('')}><X color={c.muted} size={18} strokeWidth={stroke.icon} /></Pressable> : null}
  </View>;
}

export function Row({ icon: Icon, leading, title, subtitle, trailing, onPress, divider = false, tint, accessibilityLabel }: {
  icon?: LucideIcon; leading?: ReactNode; title: string; subtitle?: string; trailing?: ReactNode; onPress?: () => void;
  divider?: boolean; tint?: string; accessibilityLabel?: string;
}) {
  const c = useColors();
  const items = <>
    {leading || (Icon ? <View style={[styles.rowIcon, { backgroundColor: c.sunken }]}><Icon size={19} strokeWidth={stroke.icon} color={c.primary} /></View> : null)}
    <View style={styles.grow}>
      <Type>{title}</Type>
      {subtitle ? <Type kind="small" muted>{subtitle}</Type> : null}
    </View>
    {trailing || (onPress ? <ChevronRight size={18} strokeWidth={stroke.icon} color={c.muted} /> : null)}
  </>;
  const style = [styles.row, tint && { backgroundColor: tint }, divider && { borderTopWidth: stroke.border, borderTopColor: c.border }];
  return onPress ? <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={({ pressed }) => [...style, { opacity: pressed ? .65 : 1 }]}>{items}</Pressable>
    : <View style={style}>{items}</View>;
}

export function Departures({ list, now, routes, onStop, onCourse, absolute = false }: {
  list: Departure[]; now: number; routes: Map<string, Route>; onStop?: (id: string) => void;
  onCourse?: (item: Departure) => void; absolute?: boolean;
}) {
  const c = useColors();
  return <Card>{list.map((item, index) => {
    const destination = departureDestination(item.headsign, item.via);
    const line = routes.get(item.route);
    const minutes = Math.max(0, Math.ceil((item.time - now) / 60));
    const time = !absolute && minutes < 60 ? minutes === 0 ? 'Imminent' : `${minutes} min` : clock(item.time);
    return <Row key={`${item.trip}/${item.stop}/${item.time}`} divider={index > 0}
      leading={<Badge line={line} fallback={item.route} />}
      title={destination.name || (line ? lineTitle(line) : 'Départ')} subtitle={item.stopName}
      onPress={onCourse && item.date && item.time <= now + 7200 ? () => onCourse(item) : onStop ? () => onStop(item.stop) : undefined}
      trailing={<View style={styles.departure}>
        <Type kind="heading" style={{ fontSize: 21, fontVariant: ['tabular-nums'], color: item.live ? c.live : c.ink }}>{time}</Type>
        {destination.via ? <Type kind="caption" style={styles.via}>{`via ${destination.via}`}</Type> : null}
        <View style={styles.inline}>{item.live ? <Radio size={12} strokeWidth={stroke.icon} color={c.live} /> : null}
          <Type kind="caption" muted={!item.live} style={item.live ? { color: c.live } : undefined}>{item.live ? 'Temps réel' : 'Théorique'}</Type>
        </View>
      </View>}
    />;
  })}</Card>;
}

export function Empty({ title, text, action, onPress }: { title: string; text?: string; action?: string; onPress?: () => void }) {
  return <Card><View style={styles.empty}>
    <Type>{title}</Type>
    {text ? <Type kind="small" muted>{text}</Type> : null}
    {action && onPress ? <Button title={action} onPress={onPress} /> : null}
  </View></Card>;
}

export function Loading({ label = 'Chargement des données' }: { label?: string }) {
  const c = useColors();
  return <View accessible accessibilityLabel={label} accessibilityRole="progressbar" style={styles.loading}>
    <ActivityIndicator color={c.primary} /><Type kind="small" muted>{label}</Type>
  </View>;
}

export function NetworkError() {
  const { retryLoad } = useTransit();
  return <Empty title="Horaires indisponibles" text="L’ouverture des données enregistrées a échoué." action="Réessayer" onPress={retryLoad} />;
}

export function Warning({ text }: { text: string }) {
  const c = useColors();
  return <View style={[styles.warning, { backgroundColor: c.alertBg }]}>
    <CircleAlert color={c.alert} size={18} strokeWidth={stroke.icon} />
    <Type kind="small" style={[styles.grow, { color: c.alert }]}>{text}</Type>
  </View>;
}

const styles = StyleSheet.create({
  screen: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: spacing.xl, gap: 18, width: '100%', maxWidth: 720, alignSelf: 'center' },
  grow: { flex: 1, minWidth: 0 },
  footer: { paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderTopWidth: stroke.border },
  detailTitle: { fontSize: 29, letterSpacing: -.9 },
  pageTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  section: { gap: spacing.sm },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  card: { borderWidth: stroke.border, borderRadius: radius.card, overflow: 'hidden' },
  icon: { width: 44, height: 44, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  buttonContainer: { maxWidth: '100%' },
  button: { minHeight: 51, borderRadius: radius.field, borderWidth: stroke.border, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 15, paddingVertical: 11, gap: 10 },
  buttonTitle: { fontFamily: displayFont, fontWeight: '400', fontSize: 17, flexGrow: 1, flexShrink: 1, minWidth: 0 },
  chip: { maxWidth: '100%', alignSelf: 'flex-start', flexShrink: 0, borderRadius: radius.pill, paddingVertical: 6, paddingHorizontal: 13, justifyContent: 'center' },
  badge: { minWidth: 41, minHeight: 39, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 2, paddingHorizontal: 6, paddingVertical: 3 },
  tramBadge: { borderRadius: 5 },
  busBadge: { borderRadius: 19, borderTopLeftRadius: 1 },
  compactTram: { minWidth: 22, minHeight: 22, borderRadius: 3, paddingVertical: 1, paddingHorizontal: 3 },
  compactBus: { minWidth: 24, minHeight: 21, borderRadius: 10, borderTopLeftRadius: 1, paddingVertical: 1, paddingHorizontal: 4 },
  whiteRim: { borderWidth: 1, borderColor: '#FFFFFF' },
  badgeOutline: { borderWidth: 1.5 },
  compactOutline: { borderRadius: 9, borderTopLeftRadius: 1 },
  badgeText: { fontFamily: displayFont, fontSize: 22, fontWeight: '400', textAlign: 'center', letterSpacing: -.3 },
  compactText: { fontSize: 12, letterSpacing: 0 },
  badgeShadow: { textShadowColor: '#150B24CC', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 1.3 },
  expressBars: { gap: 1.5, transform: [{ skewX: '-13deg' }] },
  compactBars: { gap: 1 },
  field: { minHeight: 52, borderWidth: stroke.border, borderRadius: radius.field, flexDirection: 'row', gap: 10, alignItems: 'center', paddingHorizontal: 14 },
  clear: { width: 44, height: 44, marginRight: -10, justifyContent: 'center', alignItems: 'center' },
  input: { flex: 1, minWidth: 0, minHeight: 50, paddingVertical: 8, fontSize: 16 },
  row: { minHeight: 65, paddingVertical: 11, paddingHorizontal: 13, flexDirection: 'row', gap: 11, alignItems: 'center' },
  rowIcon: { width: 39, height: 39, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  departure: { alignItems: 'flex-end', maxWidth: '37%', gap: 2 },
  via: { textAlign: 'right' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  empty: { gap: spacing.sm, padding: 18 },
  loading: { gap: 10, flexDirection: 'row', alignItems: 'center', minHeight: 54, paddingHorizontal: 14 },
  warning: { gap: 10, flexDirection: 'row', alignItems: 'center', padding: 13, borderRadius: 15 },
});
