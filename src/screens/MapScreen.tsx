import { useRef, useState } from 'react';
import { router } from 'expo-router';
import { Bookmark, LocateFixed, MapPin } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { angers, around, groupStops, meters, shapePoints, variants, type Point } from '../data/network';
import { liveVehicles } from '../data/realtime';
import { usePlaces } from '../data/places-state';
import { useTransit } from '../data/state';
import { Button, Card, Empty, IconButton, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { TransitMap } from '../ui/TransitMap';
import { stopPage, useQuery } from './shared';

export function MapScreen() {
  const d = useTransit();
  const { places } = usePlaces();
  const [center, setCenter] = useState(d.position && meters(d.position, angers) < 34_000 ? d.position : angers);
  const [view, setView] = useState(center);
  const actualCenter = useRef(center);
  const [recenter, setRecenter] = useState(0);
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
    router.push({ pathname: '/place', params: { lat: String(point.lat), lon: String(point.lon) } });
  }
  const openPlace = (id: string) => router.push({ pathname: '/place', params: { id } });
  const vehicles = liveVehicles(d.live.vehicle, d.now).filter((vehicle) => meters(view, vehicle) < 5200);
  return <Screen refresh>
    <PageTitle title="Carte" action={<IconButton icon={LocateFixed} title="Centrer sur ma position" onPress={() => void d.locate((point) => {
      if (meters(point, angers) < 34_000) { setCenter(point); pan(point); setRecenter((value) => value + 1); }
    })} />} />
    {d.positionState === 'error' || d.positionState === 'denied' ? <Warning text="Votre position est indisponible." /> : null}
    <TransitMap height={415} center={center} recenter={recenter} stops={stops?.slice(0, 320)} routes={shapes}
      vehicles={vehicles} position={d.position} places={places} onStop={stopPage} onPlace={openPlace} onPan={pan} onPin={add} />
    <View style={styles.actions}>
      <Button title="Mes lieux" icon={Bookmark} primary onPress={() => router.push('/places')} />
      <Button title="Enregistrer le centre de la carte" icon={MapPin} onPress={() => add(actualCenter.current)} />
    </View>
    {vehicles.length ? <Type kind="small" muted>Les points orange indiquent des véhicules en temps réel.</Type> : null}
    <Section title="Arrêts sur la carte">
      {stops?.length ? <Card>{groupStops(stops, 8).map((stop, i) => <Row key={stop.id} icon={MapPin} divider={i > 0}
        title={stop.name} onPress={() => stopPage(stop.id)} />)}</Card> : <Empty title="Aucun arrêt dans cette zone" />}
    </Section>
  </Screen>;
}

const styles = StyleSheet.create({ actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
