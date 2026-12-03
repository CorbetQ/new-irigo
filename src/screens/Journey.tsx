import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { Accessibility, ArrowDownUp, ArrowRight, Clock3, Footprints, LocateFixed, MapPin, Route as RouteIcon, Search } from 'lucide-react-native';
import { groupStops, getStop, hasDate, meters, searchStops } from '../data/network';
import { planJourney, searchAddresses, type Journey, type Place } from '../data/journey';
import { useTransit } from '../data/state';
import type { LocalNetwork } from '../data/storage';
import { useFollow } from '../data/follow-state';
import { wheelchairDetailsKnown } from '../data/navigation';
import { clock, compactDate, localDeparture, nowSeconds, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, Empty, Field, Loading, NetworkError, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { routeTone, stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { useQuery } from './shared';

function PlaceField({ title, value, onChange, active = false }: {
  title: string; value?: Place; onChange: (place?: Place) => void; active?: boolean;
}) {
  const d = useTransit();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [addresses, setAddresses] = useState<Place[]>([]);
  const [addressFailed, setAddressFailed] = useState(false);
  const { value: stops } = useQuery(() => d.network && open && query.trim().length >= 2
    ? searchStops(d.network.reader, query, 14) : undefined, [d.network, query, open]);

  useEffect(() => {
    setAddresses([]);
    setAddressFailed(false);
    if (!open || query.trim().length < 3) return;
    const controller = new AbortController();
    const debounce = setTimeout(() => {
      void searchAddresses(query.trim(), controller.signal).then((result) => {
        if (!controller.signal.aborted) setAddresses(result);
      }).catch(() => { if (!controller.signal.aborted) setAddressFailed(true); });
    }, 420);
    return () => { clearTimeout(debounce); controller.abort(); };
  }, [open, query]);

  function select(place: Place) {
    onChange(place);
    setQuery('');
    setOpen(false);
    Keyboard.dismiss();
  }

  return <View style={styles.fieldGroup}>
    <Type kind="small" accessibilityRole="header">{title}</Type>
    <Field icon={active ? LocateFixed : MapPin}
      accessibilityLabel={`${title}, arrêt ou adresse`} placeholder="Arrêt ou adresse"
      value={value && !open ? value.name : query} onFocus={() => { setOpen(true); setQuery(value?.name ?? query); }}
      onChangeText={(text) => { setQuery(text); if (value) onChange(undefined); }}
      onSubmitEditing={() => {
        const first = stops?.[0];
        if (first) select({ ...first, stop: first.id });
        else if (addresses[0]) select(addresses[0]);
      }} />
    {active && open ? <Chip tone="live" onPress={() => {
      if (d.position) select({ ...d.position, name: 'Ma position' });
      else void d.locate((point) => select({ ...point, name: 'Ma position' }));
    }}>{d.positionState === 'busy' ? 'Recherche de votre position' : 'Utiliser ma position'}</Chip> : null}
    {open && query.trim().length >= 2 && (!!stops?.length || !!addresses.length) ? <Card>
      {groupStops(stops ?? [], 5).map((stop, i) => <Row key={stop.id} divider={i > 0} title={stop.name} subtitle="Arrêt"
        icon={MapPin} onPress={() => select({ ...stop, stop: stop.id })} />)}
      {addresses.map((address, i) => <Row key={`${address.name}/${i}`} divider={i > 0 || !!stops?.length}
        title={address.name} subtitle="Adresse" icon={Search} onPress={() => select(address)} />)}
    </Card> : null}
    {open && addressFailed ? <Type kind="small" muted>Les adresses en ligne sont indisponibles. La recherche d’arrêts reste disponible.</Type> : null}
  </View>;
}

function Result({ option, preferred, timetable }: { option: Journey; preferred: boolean; timetable?: LocalNetwork }) {
  const { lineById } = useTransit();
  const follow = useFollow();
  const c = useColors();
  const [detailed, setDetailed] = useState(preferred);
  const duration = Math.max(1, Math.ceil((option.arrival - option.departure) / 60));
  const connections = Math.max(0, option.boardings - 1);
  const firstLine = option.legs.find((leg) => leg.kind === 'ride');
  const tone = firstLine ? routeTone(lineById.get(firstLine.route)?.color, c.dark) : null;
  const walks = option.legs.flatMap((leg, index) => leg.kind === 'walk' && leg.trace?.length
    ? [{ id: String(index), path: leg.trace, color: c.primary }] : []);
  return <Card><View style={styles.result}>
    <View style={[styles.resultTitle, { backgroundColor: tone?.fill ?? c.turquoise, borderColor: c.border }]}>
      <View style={styles.grow}><Type kind="title" style={{ color: tone?.ink ?? c.popInk }}>{`${duration} min`}</Type>
        <Type kind="small" style={{ color: tone?.ink ?? c.popInk }}>{`${clock(option.departure)} → ${clock(option.arrival)}`}</Type></View>
      <Chip tone={preferred ? 'live' : undefined}>{option.boardings === 0 ? 'À pied' : connections ? `${connections} correspondance${connections > 1 ? 's' : ''}` : 'Direct'}</Chip>
    </View>
    <View style={styles.tags}>{option.legs.map((leg, i) => leg.kind === 'ride'
      ? <Badge key={i} line={lineById.get(leg.route)} fallback={leg.route} />
      : <Footprints key={i} size={19} color={c.muted} />)}</View>
    {option.wheelchair ? wheelchairDetailsKnown(option)
      ? <Chip tone="live">Accessibilité renseignée</Chip>
      : <Warning text="Les obstacles connus sont écartés. Certains tronçons ou quais restent à vérifier." /> : null}
    <Button title="Suivre ce trajet" icon={RouteIcon} primary onPress={() => {
      follow.start(option, timetable);
      router.push('/suivi');
    }} />
    <Chip pressed={detailed} onPress={() => setDetailed(!detailed)}>{detailed ? 'Masquer les étapes' : 'Voir les étapes'}</Chip>
    {detailed ? <View>
      {option.legs.map((leg, i) => <Row key={i} divider={i > 0}
        icon={leg.kind === 'walk' ? Footprints : undefined}
        leading={leg.kind === 'ride' ? <Badge line={lineById.get(leg.route)} fallback={leg.route} /> : undefined}
        title={leg.kind === 'ride' ? `${leg.from} → ${leg.to}` : `Marcher jusqu’à ${leg.to}`}
        subtitle={leg.kind === 'ride'
          ? `${clock(leg.departure)} – ${clock(leg.arrival)} · ${leg.headsign || 'Transport'} · ${leg.live ? 'Temps réel' : 'Théorique'}`
          : `${leg.meters} m · ${Math.max(1, Math.ceil((leg.arrival - leg.departure) / 60))} min depuis ${leg.from}`} />)}
      {walks.length ? <TransitMap center={walks[0].path[0]} zoom={14} height={180} routes={walks} /> : null}
    </View> : null}
  </View></Card>;
}

export function JourneyScreen() {
  const { stop } = useLocalSearchParams<{ stop?: string }>();
  const d = useTransit();
  const [origin, setOrigin] = useState<Place>();
  const [destination, setDestination] = useState<Place>();
  const [scheduled, setScheduled] = useState(false);
  const [wheelchair, setWheelchair] = useState(false);
  const [date, setDate] = useState(parisDate(d.now).toString());
  const [time, setTime] = useState(clock(d.now));
  const [busy, setBusy] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [result, setResult] = useState<Journey[]>([]);
  const [error, setError] = useState('');
  const request = useRef(0);
  const plannedTimetable = useRef<LocalNetwork>(undefined);
  const seeded = useRef(false);
  useEffect(() => {
    if (!stop || !d.network || seeded.current) return;
    seeded.current = true;
    void getStop(d.network.reader, stop).then((value) => {
      if (value) setOrigin((current) => current ?? { ...value, stop: value.id });
    }).catch(() => {});
  }, [stop, d.network]);
  useEffect(() => () => { request.current++; }, []);

  function reset() {
    request.current++;
    setBusy(false);
    setAttempted(false);
    setResult([]);
    setError('');
  }

  async function plan() {
    if (!d.network || !d.walking || !origin || !destination) return;
    if (meters(origin, destination) < 15) {
      setError('Choisissez un point de départ différent de l’arrivée.');
      return;
    }
    const now = nowSeconds();
    let depart = now;
    if (scheduled) {
      try {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) throw new Error('format');
        depart = localDeparture(date, time);
      } catch {
        setError('Saisissez une date AAAA-MM-JJ et une heure HH:MM valides à Angers.');
        return;
      }
    }
    if (!hasDate(d.network.info, compactDate(parisDate(depart)))) {
      setError('Les horaires enregistrés ne couvrent pas cette date.');
      return;
    }
    if (depart < now - 60) {
      setError('Choisissez une heure de départ à venir.');
      return;
    }
    Keyboard.dismiss();
    reset();
    const id = request.current;
    setBusy(true);
    try {
      const proposed = await planJourney(d.network.reader, d.walking, d.network.info, origin, destination, depart, now, scheduled ? undefined : d.live.trip, wheelchair);
      if (id === request.current) { plannedTimetable.current = d.network; setResult(proposed); setAttempted(true); }
    } catch {
      if (id === request.current) setError('Le calcul n’a pas abouti. Réessayez ou choisissez deux arrêts.');
    } finally { if (id === request.current) setBusy(false); }
  }

  return <Screen details>
    <PageTitle title="Itinéraire" back />
    {d.loadError ? <NetworkError /> : !d.network ? <Loading /> : null}
    <PlaceField title="Départ" value={origin} active onChange={(place) => { reset(); setOrigin(place); }} />
    <Button title="Inverser le départ et l’arrivée" icon={ArrowDownUp} onPress={() => {
      reset(); setOrigin(destination); setDestination(origin); Keyboard.dismiss();
    }} />
    <PlaceField title="Arrivée" value={destination} onChange={(place) => { reset(); setDestination(place); }} />
    <View style={styles.tags}>
      <Chip pressed={!scheduled} onPress={() => { reset(); setScheduled(false); }}>Partir maintenant</Chip>
      <Chip pressed={scheduled} onPress={() => { reset(); setScheduled(true); }}>Programmer</Chip>
    </View>
    <Card>
      <Row icon={Accessibility} title="Mode fauteuil" subtitle={wheelchair ? 'Obstacles connus évités' : 'Filtrer les chemins et les quais'}
        trailing={<Chip pressed={wheelchair} onPress={() => { reset(); setWheelchair(!wheelchair); }}>{wheelchair ? 'Activé' : 'Activer'}</Chip>} />
    </Card>
    {scheduled ? <View style={styles.fieldGroup}>
      <Field icon={Clock3} value={date} onChangeText={(value) => { reset(); setDate(value); }} placeholder="AAAA-MM-JJ" accessibilityLabel="Date du départ, année mois jour" />
      <Field icon={Clock3} value={time} onChangeText={(value) => { reset(); setTime(value); }} placeholder="HH:MM" accessibilityLabel="Heure du départ" />
    </View> : null}
    <Button title="Voir les itinéraires" icon={ArrowRight} primary trailing disabled={!origin || !destination || !d.network || !d.walking || busy} onPress={() => void plan()} />
    {d.positionState === 'denied' || d.positionState === 'error' ? <Warning text="Votre position est indisponible. Choisissez un arrêt ou une adresse comme départ." /> : null}
    {error ? <Warning text={error} /> : null}
    {busy ? <Loading label="Calcul des itinéraires sur le téléphone" /> : null}
    {attempted && !result.length ? <Empty title="Aucun trajet trouvé dans les cinq prochaines heures"
      text="Essayez une autre heure ou choisissez des arrêts proches de votre départ et de votre destination." /> : null}
    {result.length ? <Section title="Itinéraires proposés">{result.map((item, index) =>
      <Result key={`${item.arrival}/${item.boardings}/${item.departure}`} option={item} preferred={index === 0} timetable={plannedTimetable.current} />
    )}</Section> : null}
    {!attempted && !busy ? <Type kind="small" muted><RouteIcon size={15} strokeWidth={stroke.icon} /> Calcul sur le téléphone · bus, tram et marche</Type> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  fieldGroup: { gap: 7 }, tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  result: { padding: 14, gap: 11 },
  resultTitle: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 13, paddingVertical: 8, borderRadius: 16, borderWidth: stroke.border },
  grow: { flex: 1 },
});
