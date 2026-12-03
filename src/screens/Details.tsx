import { useLocalSearchParams, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Accessibility, CalendarDays, MapPin, Route as RouteIcon, Star } from 'lucide-react-native';
import { angers, departures, getStop, hasDate, platforms, platformServices, shapePoints, variants, variantStops } from '../data/network';
import { liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, Departures, Empty, IconButton, Loading, NetworkError, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { TransitMap } from '../ui/TransitMap';
import { routeTone, useColors } from '../ui/theme';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { NoticeCard } from './Info';
import { linePage, stopPage, useQuery } from './shared';

export function LineDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const c = useColors();
  const reduced = useReducedMotion();
  const line = d.lineById.get(id);
  const tone = routeTone(line?.color, c.dark);
  const [picked, setPicked] = useState('');
  const [atStop, setAtStop] = useState('');
  const { value: catalog } = useQuery(() => d.network && variants(d.network.reader, id), [d.network, id]);
  const pickedVariant = catalog?.find((item) => item.trip === picked) ?? catalog?.[0];
  const { value: details } = useQuery(() => {
    if (!d.network || !pickedVariant) return;
    return Promise.all([variantStops(d.network.reader, pickedVariant.trip), shapePoints(d.network.reader, pickedVariant.shape)])
      .then(([stops, path]) => ({ stops, path }));
  }, [d.network, pickedVariant?.trip]);
  const selectedStop = details?.stops.find((stop) => stop.id === atStop) ?? details?.stops[0];
  const { value: next } = useQuery(() => d.network && selectedStop && departures(
    d.network.reader, d.network.info, [selectedStop.id], d.now, d.live.trip, id, 6, 12,
  ), [d.network, selectedStop?.id, d.now, d.live.trip, id]);
  const notices = d.notices.filter((item) => noticeState(item, d.now) !== 'ended' && (item.general || item.routes.includes(id)));
  const vehicles = liveVehicles(d.live.vehicle, d.now, id);
  const starred = d.prefs.lines.includes(id);
  return <Screen details refresh>
    <PageTitle title={line ? `Ligne ${line.name}` : 'Ligne'} subtitle={line?.category} back
      action={line && <IconButton title={starred ? 'Retirer la ligne des favoris' : 'Ajouter la ligne aux favoris'} icon={Star} selected={starred}
        onPress={() => d.toggle('lines', id)} />} />
    {!line ? d.loadError ? <NetworkError /> : d.network ? <Empty title="Cette ligne est indisponible" /> : <Loading /> : <>
      <BounceIn identity={id} reduced={reduced} style={[styles.lineHero, { backgroundColor: tone.fill, borderColor: c.border }]}>
        <Badge line={line} />
        <Type kind="heading" style={[styles.lineTitle, { color: tone.ink }]}>{line.label}</Type>
      </BounceIn>
      {catalog?.length ? <Section title="Direction et variante">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {catalog.map((item, index) => <Chip key={item.trip} pressed={pickedVariant?.trip === item.trip} onPress={() => { setPicked(item.trip); setAtStop(''); }}>
            {`${item.headsign || `Direction ${(item.direction ?? 0) + 1}`}${catalog.some((other, i) => i < index && other.headsign === item.headsign) ? ' · Variante' : ''}`}
          </Chip>)}
        </ScrollView>
      </Section> : null}
      {details?.stops.length ? <>
        <TransitMap center={details.stops[Math.floor(details.stops.length / 2)] ?? angers} zoom={12}
          stops={details.stops} vehicles={vehicles} onStop={stopPage}
          routes={[{ id, path: details.path.length ? details.path : details.stops, color: `#${line.color || '17634B'}` }]} />
        <Section title="Horaires à l’arrêt">
          <Type kind="small" muted>{selectedStop?.name}</Type>
          {selectedStop ? <Button title="Tous les horaires de ce quai" icon={CalendarDays} onPress={() => router.push({ pathname: '/timetable', params: { stop: selectedStop.id, route: id } })} /> : null}
          {next?.length ? <Departures list={next} now={d.now} routes={d.lineById} /> :
            <Empty title="Aucun départ dans les six prochaines heures" text="Vous pouvez choisir un autre arrêt ci-dessous." />}
        </Section>
        <Section title="Arrêts desservis"><Card>{details.stops.map((stop, i) =>
          <Row key={`${stop.id}/${i}`} icon={MapPin} divider={i > 0} title={stop.name}
            onPress={() => setAtStop(stop.id)}
            trailing={<Chip pressed={selectedStop?.id === stop.id} onPress={() => stopPage(stop.id)}>Fiche</Chip>} />
        )}</Card></Section>
      </> : catalog ? <Empty title="Les arrêts de cette variante sont indisponibles" /> : <Loading />}
      {notices.length ? <Section title="Infos trafic">{notices.map((notice) => <NoticeCard key={notice.id} notice={notice} />)}</Section> : null}
    </>}
  </Screen>;
}

export function StopDetails() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const d = useTransit();
  const [selected, setSelected] = useState<string>();
  const { value: stop } = useQuery(() => d.network && getStop(d.network.reader, id), [d.network, id]);
  const { value: nearby } = useQuery(() => d.network && stop ? platforms(d.network.reader, stop) : undefined, [d.network, stop]);
  const places = nearby ?? (stop ? [stop] : []);
  const placeIds = places.map((platform) => platform.id);
  const { value: services } = useQuery(() => d.network && placeIds.length ? platformServices(d.network.reader, placeIds) : undefined,
    [d.network, placeIds.join(' ')]);
  const directions = [...new Set(services?.flatMap((service) => service.terminus ? [service.terminus] : []) ?? [])];
  const direction = selected && directions.includes(selected) ? selected : undefined;
  const ids = direction ? [...new Set(services?.filter((service) => service.terminus === direction).map((service) => service.stop))] : placeIds;
  const shown = direction ? places.filter((platform) => ids.includes(platform.id)) : places;
  const stopKey = ids.join(' ');
  const { value: result } = useQuery(() => d.network && ids.length
    ? departures(d.network.reader, d.network.info, ids, d.now, d.live.trip, undefined, 12, 24, d.now, direction)
      .then((list) => ({ direction, stopKey, list })) : undefined,
    [d.network, stopKey, d.now, d.live.trip, direction]);
  const next = result && result.direction === direction && result.stopKey === stopKey ? result.list : undefined;
  const lineIds = [...new Set(next?.map((row) => row.route) ?? [])];
  const notices = d.notices.filter((item) => noticeState(item, d.now) !== 'ended' &&
    (item.general || ids.some((key) => item.stops.includes(key)) || lineIds.some((key) => item.routes.includes(key))));
  const starred = d.prefs.stops.includes(id);
  const valid = d.network && hasDate(d.network.info, compactDate(parisDate(d.now)));
  return <Screen details refresh>
    <PageTitle title={stop?.name || 'Arrêt'} back action={stop &&
      <IconButton title={starred ? 'Retirer l’arrêt des favoris' : 'Ajouter l’arrêt aux favoris'} icon={Star} selected={starred} onPress={() => d.toggle('stops', id)} />} />
    {d.loadError ? <NetworkError /> : stop === null ? <Empty title="Cet arrêt est indisponible" /> : !stop ? <Loading /> : <>
      <Button icon={RouteIcon} title="Préparer un trajet depuis cet arrêt" onPress={() => router.push({ pathname: '/journey', params: { stop: id } })} />
      {directions.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        <Chip pressed={!direction} onPress={() => setSelected(undefined)}>Toutes les directions</Chip>
        {directions.map((terminus) => <Chip key={terminus} pressed={direction === terminus}
          onPress={() => setSelected(terminus)}>{terminus}</Chip>)}
      </ScrollView> : null}
      <Section title="Prochains départs">
        {!valid ? <Warning text="Les horaires enregistrés sont arrivés à expiration." /> : next?.length
          ? <Departures list={next} routes={d.lineById} now={d.now} />
          : next ? <Empty title="Aucun départ dans les douze prochaines heures" /> : <Loading />}
      </Section>
      <Button title="Voir la fiche horaire" icon={CalendarDays} onPress={() => router.push({ pathname: '/timetable', params: { stop: id, all: '1', direction } })} />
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
    </>}
  </Screen>;
}

const styles = StyleSheet.create({
  chips: { gap: 8, paddingRight: 4 },
  lineHero: { gap: 12, padding: 18, borderRadius: 23, borderWidth: 3, alignItems: 'flex-start' },
  lineTitle: { fontSize: 32, letterSpacing: -1 },
});
