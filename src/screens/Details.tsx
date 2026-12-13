import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { Accessibility, CalendarDays, Clock, MapPin, Search, Route as RouteIcon, Star } from 'lucide-react-native';
import { angers, departures, getStop, hasDate, isRail, lineTitle, searchTerm, platforms, platformServices, shapePoints, type Departure } from '../data/network';
import { departureDestination, destinationKey } from '../data/destination';
import { lineItineraries } from '../data/itineraries';
import { displayLineIds, lineFive, lineFiveDirection, lineFiveDirections } from '../data/line-five';
import { liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { clock, compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, ChipRail, Departures, Empty, Field, IconButton, Loading, NetworkError, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { TransitMap } from '../ui/TransitMap';
import { routeTone, useColors } from '../ui/theme';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { NoticeCard } from './Info';
import { linePage, stopPage, useQuery } from './shared';
import { OccupancySheet } from './Occupancy';

export function LineDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const { dark } = useColors();
  const reduced = useReducedMotion();
  const line = d.lineById.get(id);
  const rail = line?.mode === 2;
  const tone = routeTone(line?.color, dark);
  const [picked, setPicked] = useState('');
  const [atStop, setAtStop] = useState('');
  const [picker, setPicker] = useState(false);
  const [query, setQuery] = useState('');
  const [allTimes, setAllTimes] = useState(false);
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
  const { value: result, failed: timeError } = useQuery(() => d.network && selectedStop && itinerary && departures(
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
      <Row key={direction.id} divider={index > 0} title={lineTitle(d.lineById.get(direction.id), direction.name)}
        subtitle={direction.label} leading={<Badge line={d.lineById.get(direction.id)} fallback={direction.name} />}
        onPress={() => linePage(direction.id)} />)}</Card>}
  </Screen>;
  return <Screen key={picker ? 'picker' : 'schedule'} details refresh>
    <PageTitle title={rail ? line.name : lineTitle(line)} subtitle={rail ? line.label : line?.category} back
      action={line && <IconButton title={starred ? 'Retirer la ligne des favoris' : 'Ajouter la ligne aux favoris'} icon={Star} selected={starred}
        onPress={() => d.toggle('lines', id)} />} />
    {!line ? d.loadError ? <NetworkError /> : d.network ? <Empty title="Cette ligne est indisponible" /> : <Loading /> : <>
      {itinerary ? <BounceIn identity={itinerary.id} reduced={reduced}>
        <Card>{choosing ? routes?.map((item, index) =>
          <Row key={item.id} icon={RouteIcon} divider={index > 0} title={item.label} onPress={() => {
            setPicked(item.id); setAtStop(''); setChoosing(false); setPicker(false); setQuery(''); setAllTimes(false);
          }} />) : <Row leading={<Badge line={line} />} title={itinerary.label} tint={tone.soft}
          subtitle={routes && routes.length > 1 ? 'Choisir une direction' : undefined}
          onPress={routes && routes.length > 1 ? () => setChoosing(true) : undefined} />}</Card>
      </BounceIn> : null}
      {itinerary ? <>
        <Card><Row icon={MapPin} title={selectedStop?.name ?? 'Choisir un arrêt'} subtitle={picker ? 'Fermer le choix' : 'Changer d’arrêt'}
          onPress={() => { setPicker(!picker); setQuery(''); }} /></Card>
        {picker ? <BounceIn identity="pick" reduced={reduced} style={styles.list}>
          <Field icon={Search} value={query} onChangeText={setQuery} placeholder="Nom de l’arrêt" accessibilityLabel="Chercher sur la ligne" autoFocus />
          <Card>{itinerary.stops.filter((stop) => searchTerm(stop.name).includes(searchTerm(query))).map((stop, i) =>
            <Row key={`${stop.id}/${i}`} icon={MapPin} divider={i > 0} title={stop.name}
              tint={stop.id === selectedStop?.id ? tone.soft : undefined}
              onPress={() => { setAtStop(stop.id); setPicker(false); setAllTimes(false); }} />)}</Card>
          {!itinerary.stops.some((stop) => searchTerm(stop.name).includes(searchTerm(query))) ? <Type muted>Aucun arrêt trouvé</Type> : null}
        </BounceIn> : <>
          <Section title="Prochains départs" action={selectedStop ? <IconButton title="Tous les horaires de ce quai" icon={CalendarDays}
            onPress={() => router.push({ pathname: '/timetable', params: { stop: selectedStop.id, route: id, itinerary: itinerary.id } })} /> : undefined}>
            {timeError ? <Warning text="Horaires indisponibles. Tire pour actualiser." /> : next?.length
              ? <Departures list={allTimes ? next : next.slice(0, 3)} now={d.now} routes={d.lineById} onCourse={setCourse} />
              : next ? <Empty title="Aucun départ dans les six prochaines heures" action="Choisir un autre arrêt" onPress={() => setPicker(true)} /> : <Loading />}
            <View style={styles.actions}>
              {next && next.length > 3 ? <Chip onPress={() => setAllTimes(!allTimes)}>{allTimes ? 'Réduire' : 'Plus de départs'}</Chip> : null}
              {selectedStop ? <Chip onPress={() => stopPage(selectedStop.id)}>Fiche de l’arrêt</Chip> : null}
            </View>
          </Section>
          <TransitMap center={selectedStop ?? path?.[Math.floor(path.length / 2)] ?? angers} zoom={14} reducedMotion={reduced}
            stops={itinerary.stops} vehicles={vehicles} onStop={stopPage}
            routes={path ? [{ id, path, color: `#${line.color || '17634B'}` }] : []} />
          <Button title="Tous les arrêts de la ligne" icon={RouteIcon} onPress={() => { setPicker(true); setQuery(''); }} />
        </>}
      </> : routes || failed ? <Empty title="Les arrêts de cette ligne sont indisponibles" /> : <Loading />}
      {notices.length ? <Section title="Infos trafic">{notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}</Section> : null}
      <DepartureOccupancy course={course} onClose={() => setCourse(undefined)} />
    </>}
  </Screen>;
}

export function StopDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const [allTimes, setAllTimes] = useState(false);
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
  const { value: result, failed: timeError } = useQuery(() => d.network && ids.length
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
      <View style={styles.actions}>
        <View style={styles.grow}><Button primary icon={RouteIcon} title="Y aller" onPress={() => router.push({ pathname: '/journey', params: { toStop: id } })} /></View>
        <View style={styles.grow}><Button title="Partir d’ici" onPress={() => router.push({ pathname: '/journey', params: { stop: id } })} /></View>
      </View>
      {directions.length > 1 ? <ChipRail>
        <Chip pressed={!direction} onPress={() => { setAllTimes(false); setSelected(undefined); }}>Toutes les directions</Chip>
        {directions.map((terminus) => <Chip key={terminus} pressed={direction === terminus}
          onPress={() => { setAllTimes(false); setSelected(terminus); }}>{labels.get(terminus) ?? terminus}</Chip>)}
      </ChipRail> : null}
      <Section title="Prochains départs">
        {timeError ? <Warning text="Horaires indisponibles. Tire pour actualiser." /> : !valid ? <Warning text="Les horaires enregistrés sont arrivés à expiration." /> : next?.length
          ? <Departures list={allTimes ? next : next.slice(0, 5)} routes={d.lineById} now={d.now} onCourse={setCourse} />
          : next ? <Empty title="Aucun départ dans les douze prochaines heures" /> : <Loading />}
        {next && next.length > 5 ? <Chip onPress={() => setAllTimes(!allTimes)}>{allTimes ? 'Réduire' : 'Plus de départs'}</Chip> : null}
      </Section>
      <Button title="Voir la fiche horaire" icon={CalendarDays} onPress={() => router.push({
        pathname: '/timetable', params: { stop: id, all: '1', destination: direction ? labels.get(direction) : undefined },
      })} />
      <Button icon={Clock} title={d.prefs.widgetStop === id ? 'Arrêt du widget de départs' : 'Utiliser cet arrêt dans le widget'}
        onPress={() => { d.setWidgetStop(id); router.push('/widget-settings'); }} />
      <Card><Row icon={Accessibility}
        title={shown.length === 1 && shown[0].wheelchair === 1 ? 'Quai accessible' : 'Accessibilité des quais'}
        subtitle={shown.length === 1 ? shown[0].wheelchair === 1 ? 'Quai signalé accessible par Irigo'
          : shown[0].wheelchair === 2 ? 'Quai signalé inaccessible par Irigo' : 'Information non renseignée'
          : `${shown.filter((place) => place.wheelchair === 1).length} quai(s) signalé(s) accessible(s) par Irigo`} /></Card>
      <TransitMap center={shown[0] ?? stop} zoom={16} height={228} stops={shown} onStop={stopPage} />
      {lineIds.length ? <Section title="Lignes avec un prochain départ"><Card>{lineIds.map((route, i) => <Row key={route} divider={i > 0}
        leading={<Badge line={d.lineById.get(route)} fallback={route} />} title={lineTitle(d.lineById.get(route), route)} onPress={() => linePage(route)} />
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
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  list: { gap: 10 },
  grow: { flex: 1, minWidth: 0 },
});
