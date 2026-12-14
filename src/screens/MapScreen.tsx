import { dockHeight } from '../ui/TabDock';
import { useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Bookmark, Dices, LocateFixed, MapPin, Radio, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { angers, around, groupStops, lineTitle, meters, searchStops, shapePoints, variants, type Point } from '../data/network';
import { journeyBounds } from '../data/journey-map';
import { lineItineraries } from '../data/itineraries';
import { isFresh, liveVehicles } from '../data/realtime';
import { usePlaces } from '../data/places-state';
import { useTransit } from '../data/state';
import { Badge, Card, Chip, Empty, Field, IconButton, Row, Section, Type, Warning } from '../ui/components';
import { useReducedMotion } from '../ui/motion';
import { spacing, stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { stopPage, useQuery } from './shared';
import { LinePicker } from './LinePicker';
import { VehicleDetails } from './VehicleDetails';

export function MapScreen() {
  const d = useTransit();
  const c = useColors();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const { places } = usePlaces();
  const [center, setCenter] = useState(d.position && meters(d.position, angers) < 34_000 ? d.position : angers);
  const [view, setView] = useState(center);
  const actualCenter = useRef(center);
  const [recenter, setRecenter] = useState(0);
  const [menu, setMenu] = useState(false);
  const [bounds, setBounds] = useState<ReturnType<typeof journeyBounds>>();
  const [query, setQuery] = useState('');
  const { value: results } = useQuery(() => d.network && menu && query.trim().length > 1
    ? searchStops(d.network.reader, query).then((stops) => ({ query, stops })) : undefined, [menu, d.network, query]);
  const [outside, setOutside] = useState(false);
  const [vehiclesOn, setVehiclesOn] = useState(true);
  const [vehicleLine, setVehicleLine] = useState<string>();
  const [vehicleDirection, setVehicleDirection] = useState<string>();
  const [choosingLine, setChoosingLine] = useState(false);
  const [vehicleId, setVehicleId] = useState<string>();
  const { value: ways } = useQuery(() => d.network && vehicleLine
    ? lineItineraries(d.network.reader, vehicleLine).then((items) => ({ line: vehicleLine, items })) : undefined, [d.network, vehicleLine]);
  const directions = ways?.line === vehicleLine ? ways?.items : undefined;
  const way = directions?.find((item) => item.id === vehicleDirection);
  const selectedLine = vehicleLine ? d.lineById.get(vehicleLine) : undefined;
  const { value: selectedTrace } = useQuery(async () => {
    const active = way ?? directions?.[0];
    if (!active || !d.network || !vehicleLine) return;
    const points = await shapePoints(d.network.reader, active.patterns[0]?.shape ?? null);
    return { id: vehicleLine, direction: vehicleDirection, path: points.length ? points : active.stops, color: `#${selectedLine?.color || '6224B9'}` };
  }, [d.network, directions, way, vehicleLine, vehicleDirection, selectedLine]);
  const { value: stops } = useQuery(() => d.network && around(d.network.reader, view, 3700), [d.network, view.lat, view.lon]);
  const { value: shapes } = useQuery(() => {
    const db = d.network?.reader;
    if (!db) return;
    return Promise.all(d.lines.filter((line) => line.mode === 0).map(async (line) => ({
      id: line.id, color: `#${line.color || '17634B'}`,
      path: await shapePoints(db, (await variants(db, line.id))[0]?.shape ?? null),
    })));
  }, [d.network, d.lines]);
  function pan(point: Point) {
    actualCenter.current = point;
    setView((current) => meters(current, point) > 160 ? point : current);
  }
  function add(point: Point) {
    setMenu(false);
    router.push({ pathname: '/place', params: { lat: String(point.lat), lon: String(point.lon) } });
  }
  function locate() {
    setOutside(false);
    void d.locate((point) => {
      if (meters(point, angers) >= 34_000) { setOutside(true); return; }
      setBounds(undefined);
      setCenter(point);
      pan(point);
      setRecenter((value) => value + 1);
      setMenu(false);
    });
  }
  const openPlace = (id: string) => router.push({ pathname: '/place', params: { id } });
  const trips = useMemo(() => way?.tripIds ?? (directions && vehicleLine
    ? new Set(directions.flatMap((item) => [...item.tripIds])) : undefined), [way, directions, vehicleLine]);
  const vehicles = vehiclesOn ? liveVehicles(d.live.vehicle, d.now, vehicleLine, trips)
    .filter((vehicle) => vehicleLine || meters(view, vehicle) < 5200)
    .map((vehicle) => ({ ...vehicle, color: `#${d.lineById.get(vehicle.route ?? '')?.color || 'FF9C5C'}` })) : [];
  const selected = vehicles.find(({ id }) => id === vehicleId);
  const trace = selectedTrace && selectedTrace.id === vehicleLine && selectedTrace.direction === vehicleDirection ? selectedTrace : undefined;
  return <View style={[styles.root, { backgroundColor: c.map }]}>
    <TransitMap fill bottomInset={dockHeight(insets.bottom) + 5} center={center} bounds={bounds} recenter={recenter} reducedMotion={reducedMotion} stops={stops?.slice(0, 320)}
      routes={vehiclesOn && trace ? [trace] : shapes} vehicles={vehicles} position={d.position} places={places}
      onStop={stopPage} onPlace={openPlace} onPan={pan} onPin={add} onVehicle={setVehicleId} />
    {selected && !menu ? <VehicleDetails vehicle={selected} onClose={() => setVehicleId(undefined)} /> : null}
    <View style={[styles.options, { top: insets.top + spacing.md }]}>
      <IconButton title="Options de la carte" icon={SlidersHorizontal} onPress={() => setMenu(true)} />
    </View>
    <Modal visible={menu} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={() => setMenu(false)}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={() => setMenu(false)} accessible={false} />
        <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.border,
          marginTop: insets.top + 16, paddingBottom: insets.bottom + spacing.sm }]}>
          <View style={styles.header}>
            <Type kind="heading" style={{ flex: 1 }} accessibilityRole="header">Options de la carte</Type>
            <IconButton title="Fermer le menu" icon={X} onPress={() => setMenu(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.menu} keyboardShouldPersistTaps="handled">
            <Field icon={Search} placeholder="Centrer sur un arrêt" accessibilityLabel="Centrer sur un arrêt" value={query} onChangeText={setQuery} />
            {results?.query === query && query.trim().length > 1 ? results.stops.length ? <Card>
              {groupStops(results.stops, 5).map((stop, i) => <Row key={stop.id} icon={MapPin} divider={i > 0}
                title={stop.name} onPress={() => {
                  setBounds(undefined); setCenter(stop); pan(stop); setVehicleId(undefined);
                  setRecenter((value) => value + 1); setQuery(''); setMenu(false);
                }} />)}
            </Card> : <Empty title="Aucun arrêt trouvé" /> : null}
            <Card>
              <Row title="Centrer sur ma position" icon={LocateFixed} onPress={locate}
                subtitle={d.positionState === 'busy' ? 'Recherche en cours' : undefined} />
              <Row divider title="Enregistrer le centre de la carte" icon={MapPin} onPress={() => add(actualCenter.current)} />
              <Row divider title="Mes lieux" icon={Bookmark} onPress={() => { setMenu(false); router.push('/places'); }} />
              <Row divider title="Découvrir l’agglo" icon={Dices} onPress={() => { setMenu(false); router.push('/discover'); }} />
            </Card>
            {outside ? <Warning text="Ta position est en dehors de la zone Irigo affichée." /> : null}
            {d.positionState === 'error' || d.positionState === 'denied' ? <Warning text="Ta position est indisponible." /> : null}
            <Section title="Véhicules en direct">
              <Card>
                <Row icon={Radio} title={vehiclesOn ? 'Afficher les véhicules' : 'Véhicules masqués'}
                  subtitle={!isFresh(d.live.vehicle, 'vehicle', d.now) ? 'Positions en direct indisponibles' : undefined}
                  trailing={<Chip pressed={vehiclesOn} onPress={() => setVehiclesOn(!vehiclesOn)}>{vehiclesOn ? 'Activé' : 'Désactivé'}</Chip>} />
                {vehiclesOn ? <Row divider leading={selectedLine ? <Badge line={selectedLine} /> : undefined}
                  title={selectedLine ? lineTitle(selectedLine) : 'Toutes les lignes'} subtitle="Filtrer par ligne"
                  onPress={() => setChoosingLine(!choosingLine)} /> : null}
              </Card>
              {vehiclesOn && choosingLine ? <>
                <Chip onPress={() => { setVehicleLine(undefined); setVehicleDirection(undefined); setChoosingLine(false); }}>Toutes les lignes</Chip>
                <LinePicker onPick={(line) => { setVehicleLine(line); setVehicleDirection(undefined); setVehicleId(undefined); setChoosingLine(false); }} />
              </> : null}
              {vehiclesOn && directions?.length ? <View style={styles.filters}>
                <Chip pressed={!vehicleDirection} onPress={() => setVehicleDirection(undefined)}>Toutes directions</Chip>
                {directions.map(({ id, label }) => <Chip key={id} pressed={vehicleDirection === id} onPress={() => setVehicleDirection(id)}>{label}</Chip>)}
              </View> : null}
              {vehiclesOn && vehicleLine ? <Chip onPress={() => {
                if (!trace?.path.length) return;
                const point = trace.path[Math.floor(trace.path.length / 2)];
                setBounds(journeyBounds(trace.path)); setCenter(point); pan(point); setRecenter((value) => value + 1); setMenu(false);
              }}>Voir sur la carte</Chip> : null}
            </Section>
            <Section title="Arrêts dans la zone affichée">
              {stops?.length ? <Card>{groupStops(stops, 8).map((stop, i) => <Row key={stop.id} icon={MapPin} divider={i > 0}
                title={stop.name} onPress={() => { setMenu(false); stopPage(stop.id); }} />)}</Card> : <Empty title="Aucun arrêt dans cette zone" />}
            </Section>
          </ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  options: { position: 'absolute', right: spacing.lg },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#150B2466' },
  sheet: { maxHeight: '82%', borderTopWidth: stroke.border, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  menu: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
