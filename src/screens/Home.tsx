import { router } from 'expo-router';
import { ArrowRight, ArrowUpRight, Dices, LocateFixed, MapPin, Search, Star, TramFront, Trees } from 'lucide-react-native';
import { Image, StyleSheet, View } from 'react-native';
import { useMemo } from 'react';
import { angers, around, departures, getStop, groupStops, hasDate, lineTitle, meters, shapePoints, variants } from '../data/network';
import { isFresh, liveVehicles, noticeState } from '../data/realtime';
import { useTransit } from '../data/state';
import { useFollow } from '../data/follow-state';
import { cityBackdropFeatures } from '../data/station-plan';
import { compactDate, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, Departures, Empty, IconButton, Loading, NetworkError, Row, Screen, Section, Type, Warning } from '../ui/components';
import { routeTone, stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { CityBackdrop } from '../ui/CityBackdrop';
import { linePage, stopPage, useQuery } from './shared';

export function Home() {
  const d = useTransit();
  const { session } = useFollow();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value: backdrop } = useQuery(() => d.walking && cityBackdropFeatures(d.walking), [d.walking]);
  const center = d.position && meters(d.position, angers) < 34_000 ? d.position : angers;
  const { value: nearby } = useQuery(() => d.network && around(d.network.reader, center, 2400), [d.network, center.lat, center.lon]);
  const { value: favorites } = useQuery(() => d.network && Promise.all(d.prefs.stops.map((id) => getStop(d.network!.reader, id))),
    [d.network, d.prefs.stops]);
  const { value: list } = useQuery(() => {
    if (!d.network || !nearby) return;
    const groups = groupStops(nearby, 3);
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
      return [...byTrip.values()].sort((a, b) => a.time - b.time).slice(0, 3);
    });
  }, [d.network, nearby, d.now, d.live.trip]);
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
  const scheduleValid = d.network && hasDate(d.network.info, compactDate(parisDate(d.now)));
  const currentPlace = center === angers ? 'Centre-ville d’Angers' : 'Autour de moi';

  return <Screen refresh>
    <View style={styles.header}>
      <Image source={require('../../assets/icon.png')} accessibilityIgnoresInvertColors style={styles.logo} />
      <View style={styles.flex}><Type kind="heading">Maine en route</Type><Type kind="small" muted>Bus, tram et TER à Angers</Type></View>
      <IconButton title="Rechercher un arrêt ou une ligne" icon={Search} onPress={() => router.push('/search')} />
    </View>

    <BounceIn identity="home" reduced={reduced} style={[styles.hero, { backgroundColor: c.hero, borderColor: c.border }]}>
      <View style={[styles.poster, { backgroundColor: c.dark ? '#2E2043' : '#F0E7F7' }]}>
        <CityBackdrop features={backdrop} />
        <Type kind="title" accessibilityRole="header" style={[styles.heroTitle, { color: c.ink }]}>{'Angers,\non bouge ?'}</Type>
      </View>
      <View style={styles.heroActions}>
        <Button title="Chercher un itinéraire" icon={ArrowRight} trailing primary onPress={() => router.push('/journey')} />
        <Button title="J’ai de la chance" icon={Dices} onPress={() => router.push('/discover')} />
        <Button title="Balades à thème" icon={Trees} onPress={() => router.push('/outings')} />
        {session ? <Button title="Reprendre mon trajet" icon={TramFront} onPress={() => router.push('/suivi')} /> : null}
      </View>
    </BounceIn>

    <View style={styles.location}>
      <View style={styles.locationLabel}>
        <MapPin size={17} strokeWidth={stroke.icon} color={c.primary} /><Type kind="small" style={styles.flex}>{currentPlace}</Type>
      </View>
      <IconButton icon={LocateFixed} title="Utiliser ma position" selected={d.positionState === 'ready'} onPress={() => void d.locate()} />
    </View>
    {d.positionState === 'denied' || d.positionState === 'error'
      ? <Warning text="Votre position est indisponible. Vous pouvez choisir un arrêt dans la recherche ou sur la carte." /> : null}
    {d.positionState === 'busy' ? <Loading label="Recherche de votre position" /> : null}

    {d.loadError ? <NetworkError /> : !d.network ? <Loading /> : !scheduleValid
      ? <Warning text="Les horaires enregistrés sont arrivés à expiration. Une connexion permet de les actualiser." /> : null}

    {scheduleValid ? <Section title="Prochains départs" action={liveTraffic
      ? <Chip tone={changes ? 'alert' : 'live'} onPress={() => router.navigate('/infos')}>{changes ? `${changes} alerte${changes > 1 ? 's' : ''}` : 'Trafic'}</Chip>
      : undefined}>
      {!list ? <Loading label="Recherche des passages" /> : list.length
        ? <Departures list={list} routes={d.lineById} now={d.now} onStop={stopPage} />
        : <Empty title="Aucun départ dans les deux prochaines heures" action="Choisir un arrêt" onPress={() => router.push('/search')} />}
    </Section> : null}

    <Section title="Mes favoris" action={<IconButton title="Ajouter des favoris" icon={Star} onPress={() => router.push('/search')} />}>
      {favoriteRoutes.length || favorites?.some(Boolean) ? <Card>
        {favoriteRoutes.map((line, i) => <Row key={line.id} divider={i > 0} leading={<Badge line={line} />} title={lineTitle(line)} tint={routeTone(line.color, c.dark).soft}
          subtitle={line.category} onPress={() => linePage(line.id)} />)}
        {favorites?.flatMap((stop, i) => stop ? [<Row key={stop.id} divider={i > 0 || favoriteRoutes.length > 0} icon={MapPin} title={stop.name}
          subtitle="Arrêt favori" onPress={() => stopPage(stop.id)} />] : [])}
      </Card> : <Empty title="Vos lignes à portée de main" text="Touchez l’étoile d’une ligne ou d’un arrêt pour l’épingler ici."
        action="Parcourir les lignes" onPress={() => router.navigate('/lignes')} />}
    </Section>

    <Section title="Arrêts à proximité">
      {nearby?.length ? <Card>{groupStops(nearby, 5).map((stop, i) => <Row key={stop.id} divider={i > 0} icon={MapPin}
        title={stop.name} subtitle={`${Math.round(stop.distance / 10) * 10} m à vol d’oiseau`} onPress={() => stopPage(stop.id)} />)}</Card>
        : d.network ? <Empty title="Aucun arrêt à proximité" action="Rechercher un arrêt" onPress={() => router.push('/search')} /> : null}
    </Section>

    <Section title="La carte du réseau" action={<IconButton title="Ouvrir la carte du réseau" icon={ArrowUpRight} onPress={() => router.navigate('/map')} />}>
      <TransitMap center={center} stops={nearby?.slice(0, 100)} routes={tram} vehicles={vehicles} position={d.position} onStop={stopPage} />
      {vehicles.length ? <Type kind="small" muted>Les points orange indiquent des véhicules en temps réel.</Type> : null}
    </Section>
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 49, height: 49, borderRadius: 16 },
  flex: { flex: 1, minWidth: 0 },
  hero: { borderRadius: 27, borderWidth: 3.5, overflow: 'hidden' },
  poster: { minHeight: 178, aspectRatio: 1.92, justifyContent: 'center', paddingBottom: 13 },
  heroTitle: { position: 'relative', zIndex: 1, marginHorizontal: 17, marginVertical: 22, fontSize: 43, lineHeight: 43, letterSpacing: -1.65 },
  heroActions: { padding: 11, gap: 10 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  locationLabel: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
