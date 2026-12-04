import { X, Radio } from 'lucide-react-native';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { departureDestination } from '../data/destination';
import { activeTripRun, getStop, meters, rideVisits } from '../data/network';
import { liveVehicles } from '../data/realtime';
import { useTransit } from '../data/state';
import { clock } from '../data/time';
import { Badge, IconButton, Type } from '../ui/components';
import { useReducedMotion } from '../ui/motion';
import { spacing, stroke, useColors } from '../ui/theme';
import { OccupancyInfo } from './Occupancy';
import { useQuery } from './shared';

export function VehicleDetails({ vehicle, onClose }: {
  vehicle: ReturnType<typeof liveVehicles>[number]; onClose: () => void;
}) {
  const d = useTransit();
  const c = useColors();
  const inset = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const { value: route } = useQuery(async () => {
    const db = d.network;
    const run = db && vehicle.trip ? await activeTripRun(db.reader, db.info, vehicle.trip, d.now, vehicle.date) : undefined;
    const visits = db && run && vehicle.trip
      ? await rideVisits(db.reader, vehicle.trip, 0, 100000, run.epoch, run.date, d.now, d.live.trip) : [];
    const matching = visits.filter(({ id, seq }) => vehicle.seq !== undefined ? seq === vehicle.seq : id === vehicle.stop)
      .sort((a, b) => Math.abs(a.arrival - d.now) - Math.abs(b.arrival - d.now))[0];
    const atStop = matching && (vehicle.status === 1 || vehicle.status === undefined && meters(vehicle, matching) <= 40);
    const next = matching && atStop ? visits.find(({ seq, skipped }) => seq > matching.seq && !skipped)
      : matching && !matching.skipped && (vehicle.status !== undefined || matching.arrival >= d.now - 30) ? matching : undefined;
    const stop = !next && vehicle.stop && db ? await getStop(db.reader, vehicle.stop) : undefined;
    return { run, next, stop, trip: vehicle.trip };
  }, [vehicle.trip, vehicle.date, vehicle.stop, vehicle.seq, vehicle.status, vehicle.lat, vehicle.lon, d.network, d.now, d.live.trip]);
  const details = route?.trip === vehicle.trip ? route : undefined;
  const line = details?.run?.route ?? vehicle.route;
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.border, paddingBottom: inset.bottom + spacing.md }]}>
        <View style={styles.header}>
          <Badge line={line ? d.lineById.get(line) : undefined} fallback={line} />
          <View style={styles.grow}>
            <Type kind="heading">{departureDestination(details?.run?.headsign ?? '').name || 'Véhicule en circulation'}</Type>
            <Type kind="caption" style={{ color: c.live }}><Radio size={12} /> Position en direct</Type>
          </View>
          <IconButton title="Fermer la fiche du véhicule" icon={X} onPress={onClose} />
        </View>
        {details?.next ? <Type>{`${vehicle.status === undefined ? 'Prochain arrêt estimé' : 'Prochain arrêt'} · ${details.next.name} · ${clock(details.next.arrival)}`}</Type> :
          details?.stop ? <Type>{`Arrêt indiqué par Irigo · ${details.stop.name}`}</Type> : <Type kind="small" muted>Prochain arrêt indisponible</Type>}
        {vehicle.trip && (details?.run?.date || vehicle.date) ? <OccupancyInfo key={vehicle.trip}
          run={{ trip: vehicle.trip, date: (details?.run?.date ?? vehicle.date)!, route: line }} /> : null}
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#150B2466' },
  sheet: { borderWidth: stroke.border, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 }, grow: { flex: 1, minWidth: 0 },
});
