import { Footprints, X } from 'lucide-react-native';
import { useMemo } from 'react';
import { Modal, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { Journey, Place } from '../data/journey';
import { journeyBounds, journeyMap, type JourneyMapLeg } from '../data/journey-map';
import type { Reader } from '../data/network';
import { useTransit } from '../data/state';
import type { SavedMap } from '../data/trip-plan';
import { Badge, Empty, IconButton, Loading, Type } from '../ui/components';
import { useReducedMotion } from '../ui/motion';
import { spacing, stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { useQuery } from './shared';

export function JourneyMap({ journey, timetable, graph, origin, destination, onClose, saved, offlineMap }: {
  journey: Journey; timetable?: Reader; graph?: Reader; origin: Place; destination: Place; onClose: () => void;
  saved?: JourneyMapLeg[]; offlineMap?: SavedMap;
}) {
  const { lineById } = useTransit();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value, failed } = useQuery(() => !saved && timetable && graph ? journeyMap(timetable, graph, journey, origin, destination) : undefined,
    [timetable, graph, journey, origin, destination, saved]);
  const legs = saved ?? value;
  const bounds = useMemo(() => journeyBounds([origin, destination, ...(legs?.flatMap(({ path }) => path) ?? [])]),
    [origin, destination, legs]);
  const lines = [...new Set(journey.legs.flatMap((leg) => leg.kind === 'ride' ? [leg.route] : []))];
  return <Modal visible animationType={reduced ? 'none' : 'slide'} onRequestClose={onClose}>
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]}>
      <View style={[styles.header, { borderColor: c.border }]}>
        <Type kind="heading" accessibilityRole="header" style={styles.grow}>Trajet sur la carte</Type>
        <IconButton title="Fermer la carte" icon={X} onPress={onClose} />
      </View>
      {failed || legs?.every(({ path }) => path.length < 2) ? <View style={styles.status}><Empty title="Le tracé de ce trajet est indisponible" /></View>
        : !legs ? <View style={styles.status}><Loading label="Chargement du trajet sur la carte" /></View>
        : <>
          <TransitMap fill center={origin} bounds={bounds} journeyEnds={[origin, destination]} reducedMotion={reduced}
            offlineStyle={offlineMap?.style} maxZoom={offlineMap?.zoom}
            routes={legs.map(({ path, route, approximate }, index) => {
              const color = route ? lineById.get(route)?.color : undefined;
              return { id: String(index), path, color: color ? `#${color}` : c.primary, dashed: !route || approximate };
            })} />
          <View style={[styles.legend, { borderColor: c.border }]}>
            {[['Départ', origin.name, c.lime], ['Arrivée', destination.name, c.coral]].map(([label, name, fill]) =>
              <View key={label} style={styles.row}>
                <View style={[styles.dot, { backgroundColor: fill, borderColor: c.popInk }]} />
                <Type kind="small" numberOfLines={1} style={styles.grow}>{`${label} · ${name}`}</Type>
              </View>)}
            <View style={styles.tags}>
              {lines.map((route) => <Badge key={route} compact line={lineById.get(route)} fallback={route} />)}
              {journey.legs.some((leg) => leg.kind === 'walk') ? <View style={styles.row}>
                <Footprints size={15} strokeWidth={stroke.icon} color={c.primary} /><Type kind="caption">À pied</Type>
              </View> : null}
            </View>
            {legs.some(({ approximate }) => approximate) ? <Type kind="caption" muted>Certains tronçons sont approximatifs.</Type> : null}
          </View>
        </>}
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.sm, borderBottomWidth: stroke.border },
  grow: { flex: 1 },
  status: { flex: 1, justifyContent: 'center', padding: spacing.md },
  legend: { borderTopWidth: stroke.border, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  dot: { width: 13, height: 13, borderRadius: 999, borderWidth: 2 },
});
