import { dockHeight } from '../ui/TabDock';
import { useMemo, useRef, useState } from 'react';
import { router } from 'expo-router';
import { Bookmark, Dices, LocateFixed, MapPin, Radio, Search, SlidersHorizontal, X } from 'lucide-react-native';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { angers, around, groupStops, lineTitle, meters, searchStops, type Point, type Stop } from '../data/network';
import { lineNetwork, tramNetwork, visibleStations } from '../data/network-map';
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
  const [focusedStop, setFocusedStop] = useState<Stop>();
  const [stationsOn, setStationsOn] = useState(true);
  const [allVehicles, setAllVehicles] = useState(false);
  const [vehiclesOn, setVehiclesOn] = useState(true);
  const [lineId, setLineId] = useState<string>();
  const [directionId, setDirectionId] = useState<string>();
  const [choosingLine, setChoosingLine] = useState(false);
  const [vehicleId, setVehicleId] = useState<string>();
  const { value: ways, failed: waysError } = useQuery(() => d.network && lineId
    ? lineItineraries(d.network.reader, lineId).then((items) => ({ line: lineId, items })) : undefined, [d.network, lineId]);
  const directions = ways?.line === lineId ? ways?.items : undefined;
  const way = directions?.find((item) => item.id === directionId);
  const selectedLine = lineId ? d.lineById.get(lineId) : undefined;
  const { value: selectedNetwork, failed: traceError } = useQuery(async () => {
    if (!selectedLine || !d.network || !directions || (directionId && !way)) return;
    const data = await lineNetwork(d.network.reader, selectedLine, way ? [way] : directions);
    return { line: selectedLine, direction: directionId, data };
  }, [d.network, directions, way, directionId, selectedLine]);
  const { value: tram } = useQuery(() => d.network && tramNetwork(d.network.reader, d.lines), [d.network, d.lines]);
  // Tracés et arrêts changent ensemble, même lors d’un changement rapide de sens.
  const network = !lineId ? tram : selectedNetwork && selectedNetwork.line === selectedLine &&
    selectedNetwork.direction === directionId ? selectedNetwork.data : undefined;
  const markers = useMemo(() => visibleStations(network?.stops ?? [], stationsOn, focusedStop),
    [network, stationsOn, focusedStop]);
  const { value: stops } = useQuery(() => menu && d.network ? around(d.network.reader, view, 3700) : undefined,
    [menu, d.network, view.lat, view.lon]);
  function selectLine(line?: string) {
    setLineId(line);
    setDirectionId(undefined);
    setVehicleId(undefined);
    setFocusedStop(undefined);
    setChoosingLine(false);
    setBounds(undefined);
  }
  function showNetwork() {
    const points = network?.routes.flatMap(route => route.path);
    if (!points?.length) return;
    const point = points[Math.floor(points.length / 2)];
    setFocusedStop(undefined);
    setBounds(journeyBounds(points));
    setCenter(point);
    pan(point);
    setRecenter(value => value + 1);
    setMenu(false);
  }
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
      setFocusedStop(undefined);
      setCenter(point);
      pan(point);
      setRecenter((value) => value + 1);
      setMenu(false);
    });
  }
  const openPlace = (id: string) => router.push({ pathname: '/place', params: { id } });
  const trips = useMemo(() => way?.tripIds ?? (directions && lineId
    ? new Set(directions.flatMap((item) => [...item.tripIds])) : undefined), [way, directions, lineId]);
  const vehicles = vehiclesOn && (!lineId || network) ? liveVehicles(d.live.vehicle, d.now, lineId, trips)
    .filter((vehicle) => lineId || (meters(view, vehicle) < 5200 &&
      (allVehicles || network?.routes.some(route => route.id === vehicle.route))))
    .map((vehicle) => ({ ...vehicle, color: `#${d.lineById.get(vehicle.route ?? '')?.color || 'FF9C5C'}` })) : [];
  const selected = vehicles.find(({ id }) => id === vehicleId);
  return <View style={[styles.root, { backgroundColor: c.map }]}>
    <TransitMap fill bottomInset={dockHeight(insets.bottom) + 5} center={center} bounds={bounds} recenter={recenter} reducedMotion={reducedMotion} networkOverview
      zoom={focusedStop ? 16 : 13} stops={markers} focusedStopId={focusedStop?.id} routes={network?.routes} vehicles={vehicles} position={d.position} places={places}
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
          <ScrollView style={{ minHeight: 0 }} contentContainerStyle={styles.menu} keyboardShouldPersistTaps="handled">
            <Field icon={Search} placeholder="Centrer sur un arrêt" accessibilityLabel="Centrer sur un arrêt" value={query} onChangeText={setQuery} />
            {results?.query === query && query.trim().length > 1 ? results.stops.length ? <Card>
              {groupStops(results.stops, 5).map((stop, i) => <Row key={stop.id} icon={MapPin} divider={i > 0}
                title={stop.name} onPress={() => {
                  setBounds(undefined); setFocusedStop(stop); setCenter(stop); pan(stop); setVehicleId(undefined);
                  setRecenter((value) => value + 1); setQuery(''); setMenu(false);
                }} />)}
            </Card> : <Empty title="Aucun arrêt trouvé" /> : null}
            <Section title="Lignes et arrêts">
              <Card>
                <Row leading={selectedLine ? <Badge line={selectedLine} /> : undefined}
                  title={selectedLine ? lineTitle(selectedLine) : 'Tramways A, B et C'} subtitle="Choisir une ligne"
                  onPress={() => setChoosingLine(!choosingLine)} />
                <Row divider icon={MapPin} title="Afficher les arrêts"
                  trailing={<Chip pressed={stationsOn} onPress={() => { setStationsOn(!stationsOn); setFocusedStop(undefined); }}>
                    {stationsOn ? 'Visibles' : 'Masqués'}</Chip>} />
              </Card>
              {choosingLine ? <>
                <Chip onPress={() => selectLine()}>Tramways A, B et C</Chip>
                <LinePicker onPick={selectLine} />
              </> : null}
              {directions?.length ? <View style={styles.filters}>
                <Chip pressed={!directionId} onPress={() => selectLine(lineId)}>Toutes directions</Chip>
                {directions.map(({ id, label }) => <Chip key={id} pressed={directionId === id}
                  onPress={() => { setDirectionId(id); setFocusedStop(undefined); setVehicleId(undefined); }}>{label}</Chip>)}
              </View> : null}
              {network?.routes.length ? <Chip onPress={showNetwork}>Voir sur la carte</Chip> : null}
              {lineId && (waysError || traceError || directions?.length === 0) ? <Warning text="Tracé indisponible pour cette ligne." /> : null}
            </Section>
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
                <Row icon={Radio} title="Afficher les véhicules"
                  subtitle={!isFresh(d.live.vehicle, 'vehicle', d.now) ? 'Positions en direct indisponibles' : undefined}
                  trailing={<Chip pressed={vehiclesOn} onPress={() => { setVehiclesOn(!vehiclesOn); setVehicleId(undefined); }}>
                    {vehiclesOn ? 'Activé' : 'Désactivé'}</Chip>} />
                {vehiclesOn && !lineId && <Row divider title="Inclure les bus du réseau"
                  trailing={<Chip pressed={allVehicles} onPress={() => setAllVehicles(!allVehicles)}>
                    {allVehicles ? 'Oui' : 'Non'}</Chip>} />}
              </Card>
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
  backdrop: { flex: 1, minHeight: 0, justifyContent: 'flex-end', backgroundColor: '#150B2466' },
  sheet: { maxHeight: '82%', borderTopWidth: stroke.border, borderTopLeftRadius: 28, borderTopRightRadius: 28 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm,
    paddingHorizontal: spacing.lg, paddingVertical: spacing.sm },
  menu: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.sm },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
