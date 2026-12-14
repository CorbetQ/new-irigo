import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { orb, OrbButton, OrbitAction, OrbitText, useGlass } from '../ui/SatelliteUI';
import { departurePair, countdown } from '../data/satellite';
import { walkMinutes } from '../data/journey';
import { router } from 'expo-router';
import { Bell, ChevronDown, Footprints, ArrowUpRight, Dices, LocateFixed, MapPin, Play, Search, Star, Bookmark, RadioTower, TramFront, Trees } from 'lucide-react-native';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useMemo, useState } from 'react';
import { angers, around, departures, getStop, groupStops, hasDate, lineTitle, meters, shapePoints, variants, type Stop } from '../data/network';
import { isFresh, liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { useFollow } from '../data/follow-state';
import { cityBackdropFeatures } from '../data/station-plan';
import { compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, ChipRail, Departures, Empty, IconButton, Loading, NetworkError, Row, Screen, Section, Type, Warning } from '../ui/components';
import { useColors } from '../ui/theme';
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
  const [pinned, setPicked] = useState<Stop>();
  const [choosing, setChoosing] = useState(false);
  const glass = useGlass();
  const insets = useSafeAreaInsets();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value: backdrop } = useQuery(() => d.walking && cityBackdropFeatures(d.walking), [d.walking]);

  const { value: favorites } = useQuery(() => d.network && Promise.all(d.prefs.stops.map((id) => getStop(d.network!.reader, id))),
    [d.network, d.prefs.stops]);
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
    return departures(d.network.reader, d.network.info, ids, d.now, d.live.trip, undefined, 2, 50).then((departures) => {
      const byTrip = new Map<string, (typeof departures)[number]>();
      for (const departure of departures) {
        const previous = byTrip.get(departure.trip);
        if (!previous || (distance.get(departure.stop) ?? Infinity) < (distance.get(previous.stop) ?? Infinity)) {
          byTrip.set(departure.trip, departure);
        }
      }
      const ordered = [...byTrip.values()].sort((a, b) => a.time - b.time);
      return { area, pinned: pinned?.id, list: ordered };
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
  const compact = size < 310;
  const numberSize = Math.round(size * (!minutes ? .093 : minutes > 99 ? .235 : .312));
  const { fontScale, height, width } = useWindowDimensions();
  const dial = first && direction && fontScale <= 1.35;
  const { next, other } = useMemo(() => departurePair(list ?? []), [list]);
  const platform = nearby?.find(stop => stop.id === first?.stop);
  const walkKey = located && platform ? `${located.lat},${located.lon},${platform.id}` : undefined;
  const { value: walk } = useQuery(() => located && platform && d.walking && d.network
    ? walkMinutes(d.network.reader, d.walking, located, platform).then(minutes => ({ walkKey, minutes })) : undefined,
    [d.network, d.walking, walkKey]);
  const duration = walk?.walkKey === walkKey ? walk?.minutes : undefined;
  const locate = () => { setPicked(undefined); setChoosing(false); void d.locate(); };
  const alternative = other && departureDestination(other.headsign, other.via);
  return <Screen refresh satellite>
    <View style={dial && { minHeight: height - insets.top, paddingBottom: 26 }}>
      <View style={orb.header}>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: choosing }} accessibilityLabel={`${first?.stopName || currentPlace}, changer d’arrêt`}
          onPress={() => setChoosing(!choosing)} style={[orb.row, orb.grow, { minHeight: 48 }]}>
          {(!session || width >= 365) && <TramFront size={23} strokeWidth={2.7} color={c.ink} />}
          <OrbitText face="heavy" size={21} numberOfLines={1} style={{ flexShrink: 1 }}>{first?.stopName || currentPlace}</OrbitText>
          <ChevronDown size={18} color={c.ink} style={choosing ? { transform: [{ rotate: '180deg' }] } : undefined} />
        </Pressable>
        {session && <Pressable accessibilityRole="button" accessibilityLabel="Reprendre mon trajet"
          style={[orb.row, { borderRadius: 24, backgroundColor: c.action, minHeight: 44, paddingHorizontal: 11, gap: 5 }]}
          onPress={() => router.push('/suivi')}>
          <Play size={16} color={c.actionInk} fill={c.actionInk} />
          <OrbitText face="heavy" size={14} style={{ color: c.actionInk }}>Suivi</OrbitText>
        </Pressable>}
        <OrbButton icon={Bell} title="Infos trafic" dot={liveTraffic && changes > 0} onPress={() => router.navigate('/infos')} />
      </View>
      {choosing ? <View style={[orb.glass, glass, { padding: 14, marginBottom: 12, gap: 8 }]}>
        <Row icon={LocateFixed} title="Utiliser ma position" onPress={locate} />
        <Row icon={Search} title="Rechercher un arrêt ou une ligne" onPress={() => router.push('/search')} />
        <ChipRail>
          <Chip pressed={!pinned} onPress={() => { setPicked(undefined); setChoosing(false); }}>{located ? 'À proximité' : 'Centre-ville'}</Chip>
          {groupStops([...(favorites ?? []).filter((stop): stop is Stop => !!stop), ...(nearby ?? [])], 8).map(stop =>
            <Chip key={stop.id} pressed={stop.name === pinned?.name} onPress={() => { setPicked(stop); setChoosing(false); }}>{stop.name}</Chip>)}
        </ChipRail>
      </View> : null}
      {dial ? <Pressable onPress={() => stopPage(first.stop)} accessibilityRole="button"
        accessibilityLabel={`${first.stopName}, ${d.lineById.get(first.route)?.name ?? first.route} vers ${direction.name}${direction.via ? ' via ' + direction.via : ''}, ${minutes ? minutes + ' min' : 'imminent'}, ${first.live ? 'temps réel' : 'théorique'}. Voir les horaires`}>
        <View style={[styles.direction, compact && { marginTop: 2, marginBottom: 4 }]}>
          <Badge size={34} line={d.lineById.get(first.route)} fallback={first.route} />
          <View style={{ flexShrink: 1 }}>
            <OrbitText face="display" size={compact ? 20 : 22} numberOfLines={2} adjustsFontSizeToFit>{direction.name || first.headsign}</OrbitText>
            {direction.via ? <OrbitText size={14}>via {direction.via}</OrbitText> : null}
          </View>
        </View>
        <Satellite key={first.trip} size={size} progress={1 - seconds / 600}>
          <View style={[orb.row, { gap: 5 }]}>
            {first.live && <RadioTower size={16} color={c.primary} />}
            <OrbitText face="heavy" size={size * .052} style={{ color: c.primary }}>{minutes ? 'Départ dans' : 'Départ'}</OrbitText>
          </View>
          <OrbitText face="display" adjustsFontSizeToFit numberOfLines={1}
            size={numberSize} style={{ textAlign: 'center', lineHeight: numberSize }}>
            {minutes || 'imminent'}
          </OrbitText>
          {minutes ? <OrbitText face="display" size={size / 15}>{minutes === 1 ? 'minute' : 'minutes'}</OrbitText> : null}
        </Satellite>
      </Pressable> : <BounceIn identity="home" reduced={reduced} style={[styles.hero, { backgroundColor: c.dark ? '#2E2043' : '#F0E7F7' }]}>
        <CityBackdrop features={backdrop} />
        <View style={styles.header}>
          <Type kind="title" accessibilityRole="header" style={styles.flex}>On va où ?</Type>
          <PetitTram size={84} tilt={7} />
        </View>
      </BounceIn>}
      {!!dial && <View style={[orb.glass, glass, { marginTop: compact ? 7 : 17, paddingHorizontal: compact ? 12 : 17, paddingVertical: compact ? 3 : 6 }]}>
        <View style={[orb.row, { minHeight: compact ? 48 : 56 }]}>
          <Pressable accessibilityRole="button" onPress={located ? () => stopPage(first.stop) : locate}
            style={[orb.row, orb.grow, { minHeight: 48, gap: 10 }]}>
            {located ? <Footprints size={20} color={c.ink} /> : <LocateFixed size={20} color={c.ink} />}
            <OrbitText style={{ flexShrink: 1 }}>{duration ? `${duration} min à pied` : located ? 'Voir l’arrêt' : 'Me localiser'}</OrbitText>
          </Pressable>
          {next && <OrbitText face="heavy">Puis {countdown(next.time, d.now)}</OrbitText>}
        </View>
        <Pressable accessibilityRole="button" onPress={() => stopPage(other?.stop ?? first.stop)}
          style={[orb.row, orb.divider, { minHeight: compact ? 48 : 56 }]}>
          {other && alternative ? <>
            <Badge size={31} line={d.lineById.get(other.route)} fallback={other.route} />
            <OrbitText numberOfLines={2} style={orb.grow}>{alternative.name}{alternative.via ? ` via ${alternative.via}` : ''}</OrbitText>
            <OrbitText>{countdown(other.time, d.now)}</OrbitText>
          </> : <OrbitText>Tous les horaires</OrbitText>}
        </Pressable>
      </View>}
      <OrbitAction style={{ marginTop: compact ? 9 : 17 }} title="Trouver un trajet" leading={Search} icon={ArrowUpRight} onPress={() => router.push('/journey')} />
    </View>
    <View style={{ gap: 18, marginTop: 18 }}>
      <ChipRail>
        <IconButton icon={Bookmark} title="Mes lieux" onPress={() => router.push('/places')} />
        {places?.map((place) => <Chip key={place.id}
          onPress={() => router.push({ pathname: '/journey', params: { place: place.id } })}>{place.label}</Chip>)}
        <Chip onPress={() => router.push('/planned-trips')}>Trajets enregistrés</Chip>
      </ChipRail>
      <Type kind="heading" accessibilityRole="header">{dial ? 'Autres départs à proximité' : 'Prochains départs'}</Type>
      {favorites?.some(Boolean) ? <ChipRail>
        <Chip pressed={!pinned} onPress={() => setPicked(undefined)}>{located ? 'À proximité' : 'Centre-ville'}</Chip>
        {favorites.map((stop) => stop ? <Chip key={stop.id} pressed={stop.id === pinned?.id}
          onPress={() => setPicked(stop)}>{stop.name}</Chip> : null)}
      </ChipRail> : null}
      {d.position && !located && !pinned ? <Warning text="Ta position est hors de l’agglomération. Les départs affichés sont ceux du centre-ville." /> : null}
      {d.positionState === 'denied' || d.positionState === 'error'
        ? <Warning text="Votre position est indisponible. Vous pouvez choisir un arrêt dans la recherche ou sur la carte." /> : null}
      {d.positionState === 'busy' ? <Loading label="Recherche de votre position" /> : null}

      {d.loadError ? <NetworkError /> : !d.network ? <Loading /> : !scheduleValid
        ? <Warning text="Les horaires enregistrés sont arrivés à expiration. Une connexion permet de les actualiser." /> : null}

      {scheduleValid ? boardError || zoneError ? <Empty title="Passages indisponibles" action="Choisir un arrêt" onPress={() => router.push('/search')} />
        : !list ? <Loading label="Recherche des passages" /> : list.length
          ? dial && list.length === 1 ? <Type>Aucun autre passage dans les deux heures.</Type> : <Departures list={dial ? list.slice(1, 5) : list.slice(0, 5)} routes={d.lineById} now={d.now} onStop={stopPage} />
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
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  direction: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, marginTop: 8, marginBottom: 11 },
  flex: { flex: 1, minWidth: 0 },
  hero: { borderRadius: 27, overflow: 'hidden', paddingHorizontal: 15, paddingBottom: 24 },
  explore: { flexDirection: 'row', gap: 8 },
});
