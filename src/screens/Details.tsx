import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Accessibility, CalendarDays, Clock, MapPin, Route as RouteIcon, Star } from 'lucide-react-native';
import { angers, departures, getStop, hasDate, isRail, platforms, platformServices, shapePoints, type Departure } from '../data/network';
import { departureDestination, destinationKey } from '../data/destination';
import { lineItineraries } from '../data/itineraries';
import { displayLineIds, lineFive, lineFiveDirection, lineFiveDirections } from '../data/line-five';
import { liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { clock, compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, Departures, Empty, IconButton, Loading, NetworkError, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { TransitMap } from '../ui/TransitMap';
import { routeTone, useColors } from '../ui/theme';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { NoticeCard } from './Info';
import { linePage, stopPage, useQuery } from './shared';
import { OccupancySheet } from './Occupancy';

export function LineDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const c = useColors();
  const reduced = useReducedMotion();
  const line = d.lineById.get(id);
  const tone = routeTone(line?.color, c.dark);
  const [picked, setPicked] = useState('');
  const [atStop, setAtStop] = useState('');
  const [choosing, setChoosing] = useState(false);
  const [course, setCourse] = useState<Departure>();
  const { value: catalog, failed } = useQuery(() => d.network && id !== lineFive
    ? lineItineraries(d.network.reader, id).then((items) => ({ id, items })) : undefined, [d.network, id]);
  const routes = catalog?.id === id ? catalog.items : undefined;
  const itinerary = routes?.find((item) => item.id === picked) ?? routes?.[0];
  const selectedStop = itinerary?.stops.find((stop) => stop.id === atStop) ?? itinerary?.stops[0];
  const onMap = itinerary?.patterns.find((item) => item.stops.some((stop) => stop.id === selectedStop?.id)) ?? itinerary?.patterns[0];
  const { value: shape } = useQuery(() => d.network && onMap && shapePoints(d.network.reader, onMap.shape)
    .then((points) => ({ trip: onMap.trip, points })), [d.network, onMap]);
  const path = shape?.trip === onMap?.trip && shape?.points.length ? shape.points : onMap?.stops;
  const { value: result } = useQuery(() => d.network && selectedStop && itinerary && departures(
    d.network.reader, d.network.info, [selectedStop.id], d.now, d.live.trip, id, 6, 12, d.now, undefined, (item) => itinerary.tripIds.has(item.trip),
  ).then((list) => ({ stop: selectedStop.id, itinerary: itinerary.id, list })), [d.network, selectedStop?.id, d.now, d.live.trip, id, itinerary]);
  const next = result?.stop === selectedStop?.id && result?.itinerary === itinerary?.id ? result?.list : undefined;
  const notices = d.notices.filter((item) => noticeState(item, d.now) !== 'ended' && (item.general || displayLineIds(item.routes).includes(id)));
  const trips = lineFiveDirection(id) && new Set(routes?.flatMap((route) => [...route.tripIds]));
  const vehicles = liveVehicles(d.live.vehicle, d.now, id, trips);
  const starred = d.prefs.lines.includes(id);
  if (id === lineFive) return <Screen details>
    <PageTitle title="Ligne 5" subtitle="Choisir le sens de la boucle AquaVita" back />
    {d.loadError ? <NetworkError /> : !d.network ? <Loading /> : <Card>{lineFiveDirections.map((direction, index) =>
      <Row key={direction.id} divider={index > 0} title={direction.label} leading={<Badge line={d.lineById.get(direction.id)} fallback={direction.name} />}
        onPress={() => linePage(direction.id)} />)}</Card>}
  </Screen>;
  return <Screen details refresh>
    <PageTitle title={line ? `Ligne ${line.name}` : 'Ligne'} subtitle={line?.category} back
      action={line && <IconButton title={starred ? 'Retirer la ligne des favoris' : 'Ajouter la ligne aux favoris'} icon={Star} selected={starred}
        onPress={() => d.toggle('lines', id)} />} />
    {!line ? d.loadError ? <NetworkError /> : d.network ? <Empty title="Cette ligne est indisponible" /> : <Loading /> : <>
      <BounceIn identity={id} reduced={reduced} style={[styles.lineHero, { backgroundColor: tone.fill, borderColor: c.border }]}>
        <Badge line={line} />
        <Type kind="heading" style={[styles.lineTitle, { color: tone.ink }]}>{line.label}</Type>
      </BounceIn>
      {itinerary ? <Card>{choosing ? routes?.map((item, index) =>
        <Row key={item.id} icon={RouteIcon} divider={index > 0} title={item.label} onPress={() => {
          setPicked(item.id); setAtStop(''); setChoosing(false);
        }} />) : <Row icon={RouteIcon} title={itinerary.label}
        subtitle={routes && routes.length > 1 ? 'Choisir une direction' : undefined}
        onPress={routes && routes.length > 1 ? () => setChoosing(true) : undefined} />}</Card> : null}
      {itinerary ? <>
        <TransitMap center={path?.[Math.floor(path.length / 2)] ?? angers} zoom={12}
          stops={itinerary.stops} vehicles={vehicles} onStop={stopPage}
          routes={path ? [{ id, path, color: `#${line.color || '17634B'}` }] : []} />
        <Section title="Horaires à l’arrêt">
          <Type kind="small" muted>{selectedStop?.name}</Type>
          {selectedStop ? <Button title="Tous les horaires de ce quai" icon={CalendarDays} onPress={() => router.push({
            pathname: '/timetable', params: { stop: selectedStop.id, route: id, itinerary: itinerary.id },
          })} /> : null}
          {next?.length ? <Departures list={next} now={d.now} routes={d.lineById} onCourse={setCourse} /> :
            next ? <Empty title="Aucun départ dans les six prochaines heures" text="Vous pouvez choisir un autre arrêt ci-dessous." /> : <Loading />}
        </Section>
        <Section title="Arrêts desservis"><Card>{itinerary.stops.map((stop, i) =>
          <Row key={`${stop.id}/${i}`} icon={MapPin} divider={i > 0} title={stop.name}
            onPress={() => setAtStop(stop.id)}
            trailing={<Chip pressed={selectedStop?.id === stop.id} onPress={() => stopPage(stop.id)}>Fiche</Chip>} />
        )}</Card></Section>
      </> : routes || failed ? <Empty title="Les arrêts de cette ligne sont indisponibles" /> : <Loading />}
      {notices.length ? <Section title="Infos trafic">{notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}</Section> : null}
      <DepartureOccupancy course={course} onClose={() => setCourse(undefined)} />
    </>}
  </Screen>;
}

export function StopDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const [selected, setSelected] = useState<string>();
  const [course, setCourse] = useState<Departure>();
  const { value: stop } = useQuery(() => d.network && getStop(d.network.reader, id), [d.network, id]);
  const { value: nearby } = useQuery(() => d.network && stop ? platforms(d.network.reader, stop) : undefined, [d.network, stop]);
  const places = nearby ?? (stop ? [stop] : []);
  const placeIds = places.map((platform) => platform.id);
  const { value: services } = useQuery(() => d.network && placeIds.length ? platformServices(d.network.reader, placeIds) : undefined,
    [d.network, placeIds.join(' ')]);
  const labels = new Map<string, string>();
  for (const { terminus } of services ?? []) if (terminus && !labels.has(destinationKey(terminus))) {
    labels.set(destinationKey(terminus), departureDestination(terminus).name);
  }
  const directions = [...labels.keys()];
  const direction = selected && directions.includes(selected) ? selected : undefined;
  const ids = direction ? [...new Set(services?.filter((service) => service.terminus && destinationKey(service.terminus) === direction).map((service) => service.stop))] : placeIds;
  const shown = direction ? places.filter((platform) => ids.includes(platform.id)) : places;
  const stopKey = ids.join(' ');
  const { value: result } = useQuery(() => d.network && ids.length
    ? departures(d.network.reader, d.network.info, ids, d.now, d.live.trip, undefined, 12, 24, d.now, undefined,
      direction ? (item) => destinationKey(item.headsign) === direction : undefined)
      .then((list) => ({ direction, stopKey, list })) : undefined,
    [d.network, stopKey, d.now, d.live.trip, direction]);
  const next = result && result.direction === direction && result.stopKey === stopKey ? result.list : undefined;
  const lineIds = [...new Set(next?.map((row) => row.route) ?? [])];
  const notices = d.notices.filter((item) => noticeState(item, d.now) !== 'ended' &&
    (item.general || ids.some((key) => item.stops.includes(key)) || displayLineIds(item.routes).some((key) => lineIds.includes(key))));
  const starred = d.prefs.stops.includes(id);
  const info = isRail(id) ? d.network?.reader.rail?.info : d.network?.info;
  const valid = info && hasDate(info, compactDate(parisDate(d.now)));
  return <Screen details refresh>
    <PageTitle title={stop?.name || 'Arrêt'} back action={stop &&
      <IconButton title={starred ? 'Retirer l’arrêt des favoris' : 'Ajouter l’arrêt aux favoris'} icon={Star} selected={starred} onPress={() => d.toggle('stops', id)} />} />
    {d.loadError ? <NetworkError /> : stop === null ? <Empty title="Cet arrêt est indisponible" /> : !stop ? <Loading /> : <>
      <Button icon={RouteIcon} title="Préparer un trajet depuis cet arrêt" onPress={() => router.push({ pathname: '/journey', params: { stop: id } })} />
      <Button icon={Clock} title={d.prefs.widgetStop === id ? 'Arrêt du widget de départs' : 'Utiliser cet arrêt dans le widget'}
        onPress={() => { d.setWidgetStop(id); router.push('/widget-settings'); }} />
      {directions.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip pressed={!direction} onPress={() => setSelected(undefined)}>Toutes les directions</Chip>
        {directions.map((terminus) => <Chip key={terminus} pressed={direction === terminus}
          onPress={() => setSelected(terminus)}>{labels.get(terminus) ?? terminus}</Chip>)}
      </ScrollView> : null}
      <Section title="Prochains départs">
        {!valid ? <Warning text="Les horaires enregistrés sont arrivés à expiration." /> : next?.length
          ? <Departures list={next} routes={d.lineById} now={d.now} onCourse={setCourse} />
          : next ? <Empty title="Aucun départ dans les douze prochaines heures" /> : <Loading />}
      </Section>
      <Button title="Voir la fiche horaire" icon={CalendarDays} onPress={() => router.push({
        pathname: '/timetable', params: { stop: id, all: '1', destination: direction ? labels.get(direction) : undefined },
      })} />
      <Card><Row icon={Accessibility}
        title={shown.length === 1 && shown[0].wheelchair === 1 ? 'Quai accessible' : 'Accessibilité des quais'}
        subtitle={shown.length === 1 ? shown[0].wheelchair === 1 ? 'Quai signalé accessible par Irigo'
          : shown[0].wheelchair === 2 ? 'Quai signalé inaccessible par Irigo' : 'Information non renseignée'
          : `${shown.filter((place) => place.wheelchair === 1).length} quai(s) signalé(s) accessible(s) par Irigo`} /></Card>
      <TransitMap center={shown[0] ?? stop} zoom={16} height={228} stops={shown} onStop={stopPage} />
      {lineIds.length ? <Section title="Lignes avec un prochain départ"><Card>{lineIds.map((route, i) => <Row key={route} divider={i > 0}
        leading={<Badge line={d.lineById.get(route)} fallback={route} />} title={d.lineById.get(route)?.label || `Ligne ${route}`} onPress={() => linePage(route)} />
      )}</Card></Section> : null}
      {notices.length ? <Section title="Infos trafic">{notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}</Section> : null}
      <DepartureOccupancy course={course} onClose={() => setCourse(undefined)} />
    </>}
  </Screen>;
}

function DepartureOccupancy({ course, onClose }: { course?: Departure; onClose: () => void }) {
  if (!course?.date) return null;
  return <OccupancySheet run={{ trip: course.trip, date: course.date, route: course.route }}
    title={`${clock(course.time)} · ${departureDestination(course.headsign, course.via).name || course.stopName}`} onClose={onClose} />;
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingRight: 4 },
  lineHero: { gap: 12, padding: 18, borderRadius: 23, borderWidth: 3, alignItems: 'flex-start' },
  lineTitle: { fontSize: 32, letterSpacing: -1 },
});
