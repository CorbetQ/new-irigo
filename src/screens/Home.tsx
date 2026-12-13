import { router } from 'expo-router';
import { ArrowRight, ArrowUpRight, Dices, LocateFixed, MapPin, Search, Star, Bookmark, RadioTower, TramFront, Trees } from 'lucide-react-native';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useMemo, useState } from 'react';
import { angers, around, departures, getStop, groupStops, hasDate, lineTitle, meters, shapePoints, variants } from '../data/network';
import { isFresh, liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { useFollow } from '../data/follow-state';
import { cityBackdropFeatures } from '../data/station-plan';
import { compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, ChipRail, Departures, Empty, IconButton, Loading, NetworkError, Row, Screen, Section, Type, Warning } from '../ui/components';
import { stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { usePlaces } from '../data/places-state';
import { Satellite, useDialSize } from '../ui/Satellite';
import { PetitTram } from '../ui/PetitTram';
import { departureDestination } from '../data/destination';
import { CityBackdrop } from '../ui/CityBackdrop';
import { linePage, stopPage, useQuery } from './shared';

export function Home() {
  const d = useTransit();
  const { session } = useFollow();
  const { places } = usePlaces();
  const [picked, setPicked] = useState<string>();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value: backdrop } = useQuery(() => d.walking && cityBackdropFeatures(d.walking), [d.walking]);

  const { value: favorites } = useQuery(() => d.network && Promise.all(d.prefs.stops.map((id) => getStop(d.network!.reader, id))),
    [d.network, d.prefs.stops]);
  const pinned = favorites?.find((stop) => stop && stop.id === picked && d.prefs.stops.includes(stop.id));
  const located = d.position && meters(d.position, angers) < 34_000 ? d.position : undefined;
  const center = pinned ?? located ?? angers;
  const area = `${center.lat}/${center.lon}`;
  const { value: zone, failed: zoneError } = useQuery(() => d.network && around(d.network.reader, center, 2400)
    .then((stops) => ({ area, stops })), [d.network, area]);
  const nearby = zone?.area === area ? zone.stops : undefined;
  const { value: board, failed: boardError } = useQuery(() => {
    if (!d.network || !nearby) return;
    const groups = pinned ? [pinned] : groupStops(nearby, 3);
    const ids = nearby.filter((stop) => groups.some((group) => group.name === stop.name && meters(group, stop) < 280)).map((stop) => stop.id);
    const distance = new Map(nearby.map((stop) => [stop.id, stop.distance]));
    return departures(d.network.reader, d.network.info, ids, d.now, d.live.trip, undefined, 2, 20).then((departures) => {
      const byTrip = new Map<string, (typeof departures)[number]>();
      for (const departure of departures) {
        const previous = byTrip.get(departure.trip);
        if (!previous || (distance.get(departure.stop) ?? Infinity) < (distance.get(previous.stop) ?? Infinity)) {
          byTrip.set(departure.trip, departure);
        }
      }
      return { area, pinned: pinned?.id, list: [...byTrip.values()].sort((a, b) => a.time - b.time).slice(0, 3) };
    });
  }, [d.network, nearby, d.now, d.live.trip, pinned?.id]);
  const list = board?.area === area && board.pinned === pinned?.id ? board.list : undefined;
  const { value: tram } = useQuery(() => {
    const network = d.network;
    if (!network) return;
    return Promise.all(d.lines.filter((line) => line.mode === 0).map(async (line) => {
      const current = (await variants(network.reader, line.id))[0];
      return { id: line.id, color: `#${line.color || '17634B'}`, path: await shapePoints(network.reader, current?.shape ?? null) };
    }));
  }, [d.network, d.lines]);
  const liveTraffic = isFresh(d.live.alert, 'alert', d.now);
  const changes = d.notices.filter((notice) => noticeState(notice, d.now) === 'active').length;
  const vehicles = useMemo(() => liveVehicles(d.live.vehicle, d.now).filter((vehicle) => meters(center, vehicle) < 2300), [d.live.vehicle, d.now, center.lat, center.lon]);
  const favoriteRoutes = d.lines.filter((line) => d.prefs.lines.includes(line.id));
  const today = compactDate(parisDate(d.now));
  const scheduleValid = d.network && (hasDate(d.network.info, today) ||
    (d.network.reader.rail && hasDate(d.network.reader.rail.info, today)));
  const currentPlace = pinned?.name ?? (located ? 'Autour de moi' : 'Centre-ville d’Angers');

  const first = scheduleValid && !boardError && !zoneError ? list?.[0] : undefined;
  const direction = first && departureDestination(first.headsign, first.via);
  const seconds = first ? Math.max(0, first.time - d.now) : 0;
  const minutes = Math.ceil(seconds / 60);
  const size = useDialSize();
  const { fontScale } = useWindowDimensions();
  const dial = first && direction && fontScale <= 1.35;
  return <Screen refresh>
    <View style={styles.header}>
      <View style={styles.flex}>
        <Type kind="heading" accessibilityRole="header">{first?.stopName || 'Maine en route'}</Type>
        <View style={styles.locationLabel}>
          <MapPin size={15} strokeWidth={stroke.icon} color={c.primary} /><Type kind="small" muted style={styles.flex}>{currentPlace}</Type>
        </View>
      </View>
      <IconButton icon={LocateFixed} title="Utiliser ma position" selected={!pinned && !!located}
        onPress={() => { setPicked(undefined); void d.locate(); }} />
      <IconButton title="Rechercher un arrêt ou une ligne" icon={Search} onPress={() => router.push('/search')} />
    </View>
    {session ? <Button title="Reprendre mon trajet" icon={TramFront} primary onPress={() => router.push('/suivi')} /> : null}
    {dial ? <Pressable onPress={() => stopPage(first.stop)} accessibilityRole="button"
      accessibilityLabel={`${first.stopName}, ${d.lineById.get(first.route)?.name ?? first.route} vers ${direction.name}${direction.via ? ' via ' + direction.via : ''}, ${minutes ? minutes + ' min' : 'imminent'}, ${first.live ? 'temps réel' : 'théorique'}. Voir les horaires`}>
      <View style={styles.direction}>
        <Badge line={d.lineById.get(first.route)} fallback={first.route} />
        <View style={{ flexShrink: 1 }}>
          <Type kind="heading" style={{ fontSize: 21 }}>{direction.name || first.headsign}</Type>
          {direction.via ? <Type kind="small">via {direction.via}</Type> : null}
        </View>
      </View>
      <Satellite key={first.trip} size={size} progress={1 - seconds / 900}>
        <Type>Départ {minutes ? 'dans' : ''}</Type>
        <Type kind="title" adjustsFontSizeToFit numberOfLines={1} style={{ fontSize: minutes ? size * .26 : size * .093 }}>
          {minutes || 'imminent'}
        </Type>
        {minutes ? <Type>{minutes === 1 ? 'minute' : 'minutes'}</Type> : null}
        <Type kind="caption" style={{ marginTop: 6 }}>{first.live ? 'Temps réel' : 'Théorique'}</Type>
      </Satellite>
    </Pressable> : <BounceIn identity="home" reduced={reduced} style={[styles.hero, { backgroundColor: c.dark ? '#2E2043' : '#F0E7F7' }]}>
      <CityBackdrop features={backdrop} />
      <View style={styles.header}>
        <Type kind="title" accessibilityRole="header" style={styles.flex}>On va où ?</Type>
        <PetitTram size={84} tilt={7} />
      </View>
    </BounceIn>}
    <Button title="Chercher un itinéraire" icon={ArrowRight} trailing primary onPress={() => router.push('/journey')} />
    <ChipRail>
      <IconButton icon={Bookmark} title="Mes lieux" onPress={() => router.push('/places')} />
      {places?.map((place) => <Chip key={place.id}
        onPress={() => router.push({ pathname: '/journey', params: { place: place.id } })}>{place.label}</Chip>)}
      <Chip onPress={() => router.push('/planned-trips')}>Trajets enregistrés</Chip>
    </ChipRail>
    <Type kind="heading" accessibilityRole="header">{dial ? 'Départs suivants' : 'Prochains départs'}</Type>
    {favorites?.some(Boolean) ? <ChipRail>
      <Chip pressed={!pinned} onPress={() => setPicked(undefined)}>{located ? 'À proximité' : 'Centre-ville'}</Chip>
      {favorites.map((stop) => stop ? <Chip key={stop.id} pressed={stop.id === pinned?.id}
        onPress={() => setPicked(stop.id)}>{stop.name}</Chip> : null)}
    </ChipRail> : null}
    {d.position && !located && !pinned ? <Warning text="Ta position est hors de l’agglomération. Les départs affichés sont ceux du centre-ville." /> : null}
    {d.positionState === 'denied' || d.positionState === 'error'
      ? <Warning text="Votre position est indisponible. Vous pouvez choisir un arrêt dans la recherche ou sur la carte." /> : null}
    {d.positionState === 'busy' ? <Loading label="Recherche de votre position" /> : null}

    {d.loadError ? <NetworkError /> : !d.network ? <Loading /> : !scheduleValid
      ? <Warning text="Les horaires enregistrés sont arrivés à expiration. Une connexion permet de les actualiser." /> : null}

    {scheduleValid ? boardError || zoneError ? <Empty title="Passages indisponibles" action="Choisir un arrêt" onPress={() => router.push('/search')} />
      : !list ? <Loading label="Recherche des passages" /> : list.length
        ? dial && list.length === 1 ? <Type>Aucun autre passage dans les deux heures.</Type> : <Departures list={dial ? list.slice(1) : list} routes={d.lineById} now={d.now} onStop={stopPage} />
        : <Empty title="Aucun départ dans les deux prochaines heures" action="Choisir un arrêt" onPress={() => router.push('/search')} /> : null}
    {liveTraffic && changes ? <Card><Row icon={RadioTower} title={`${changes} alerte${changes > 1 ? 's' : ''} en cours`}
      tint={c.alertBg} onPress={() => router.navigate('/infos')} /></Card> : null}
    <Section title="Mes favoris" action={<IconButton title="Ajouter des favoris" icon={Star} onPress={() => router.push('/search')} />}>
      {favoriteRoutes.length || favorites?.some(Boolean) ? <Card>
        {favoriteRoutes.map((line, i) => <Row key={line.id} divider={i > 0} leading={<Badge line={line} />} title={lineTitle(line)}
          subtitle={line.category} onPress={() => linePage(line.id)} />)}
        {favorites?.flatMap((stop, i) => stop ? [<Row key={stop.id} divider={i > 0 || favoriteRoutes.length > 0} icon={MapPin} title={stop.name}
          subtitle="Arrêt favori" onPress={() => stopPage(stop.id)} />] : [])}
      </Card> : <Empty title="Vos lignes à portée de main" text="Touchez l’étoile d’une ligne ou d’un arrêt pour l’épingler ici."
        action="Parcourir les lignes" onPress={() => router.navigate('/lignes')} />}
    </Section>

    <Section title="Explorer Angers">
      <View style={styles.explore}>
        <View style={styles.flex}><Button title="J’ai de la chance" icon={Dices} onPress={() => router.push('/discover')} /></View>
        <View style={styles.flex}><Button title="Balades à thème" icon={Trees} onPress={() => router.push('/outings')} /></View>
      </View>
    </Section>
    <Section title="Arrêts à proximité">
      {nearby?.length ? <Card>{groupStops(nearby, 5).map((stop, i) => <Row key={stop.id} divider={i > 0} icon={MapPin}
        title={stop.name} subtitle={`${Math.round(stop.distance / 10) * 10} m à vol d’oiseau`} onPress={() => stopPage(stop.id)} />)}</Card>
        : d.network ? <Empty title="Aucun arrêt à proximité" action="Rechercher un arrêt" onPress={() => router.push('/search')} /> : null}
    </Section>

    <Section title="La carte du réseau" action={<IconButton title="Ouvrir la carte du réseau" icon={ArrowUpRight} onPress={() => router.navigate('/map')} />}>
      <TransitMap center={center} reducedMotion={reduced} stops={nearby?.slice(0, 100)} routes={tram} vehicles={vehicles} position={d.position} onStop={stopPage} />
      {vehicles.length ? <Type kind="small" muted>Les points orange indiquent des véhicules en temps réel.</Type> : null}
    </Section>
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  direction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginBottom: 15 },
  flex: { flex: 1, minWidth: 0 },
  hero: { borderRadius: 27, overflow: 'hidden', paddingHorizontal: 15, paddingBottom: 24 },
  locationLabel: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  explore: { flexDirection: 'row', gap: 8 },
});
