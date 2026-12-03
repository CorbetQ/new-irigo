import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Keyboard, StyleSheet, View } from 'react-native';
import { Accessibility, ArrowDownUp, ArrowRight, Clock3, Footprints, Route as RouteIcon } from 'lucide-react-native';
import { getStop, hasDate, meters } from '../data/network';
import { planJourney, type Journey, type Place } from '../data/journey';
import { useTransit } from '../data/state';
import type { LocalNetwork } from '../data/storage';
import { useFollow } from '../data/follow-state';
import { wheelchairDetailsKnown } from '../data/navigation';
import { clock, compactDate, localDeparture, nowSeconds, parisDate } from '../data/time';
import { Badge, Button, Card, Chip, Empty, Field, Loading, NetworkError, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { routeTone, stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { PlaceField } from './PlaceField';
import { usePlaces } from '../data/places-state';
import { completedTrip } from '../data/personal-store';
import { discoveryPlace } from '../data/discovery';

function Result({ option, preferred, timetable, origin, destination }: {
  option: Journey; preferred: boolean; timetable?: LocalNetwork; origin?: Place; destination?: Place;
}) {
  const { lineById } = useTransit();
  const follow = useFollow();
  const c = useColors();
  const [detailed, setDetailed] = useState(preferred);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState(false);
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
    <Button title="Suivre ce trajet" icon={RouteIcon} primary disabled={starting} onPress={() => {
      setStarting(true);
      setStartError(false);
      void follow.start(option, timetable, origin, destination).then(() => router.push('/suivi'))
        .catch(() => setStartError(true)).finally(() => setStarting(false));
    }} />
    {startError ? <Warning text="Le suivi n’a pas pu démarrer. Réessaie." /> : null}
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
  const { stop, place, discovery, repeat } = useLocalSearchParams<{ stop?: string; place?: string; discovery?: string; repeat?: string }>();
  const d = useTransit();
  const { places } = usePlaces();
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
  const seedDestination = useRef(false);
  useEffect(() => {
    if (!stop || !d.network || seeded.current) return;
    seeded.current = true;
    void getStop(d.network.reader, stop).then((value) => {
      if (value) setOrigin((current) => current ?? { ...value, stop: value.id });
    }).catch(() => {});
  }, [stop, d.network]);
  useEffect(() => {
    if (seedDestination.current) return;
    const saved = places?.find((item) => item.id === place);
    const target = saved ? { lat: saved.lat, lon: saved.lon, name: saved.label, stop: saved.stop } : discovery ? discoveryPlace(discovery) : undefined;
    if (target) {
      seedDestination.current = true;
      setDestination((current) => current ?? target);
    }
  }, [discovery, place, places]);
  useEffect(() => {
    if (!repeat) return;
    let active = true;
    void completedTrip(repeat).then((trip) => {
      if (!active || !trip) return;
      setOrigin((current) => current ?? trip.from.place);
      setDestination((current) => current ?? trip.to.place);
      setWheelchair(trip.wheelchair);
    }).catch(() => {});
    return () => { active = false; };
  }, [repeat]);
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
    <PlaceField title="Départ" value={origin} active personal onChange={(place) => { reset(); setOrigin(place); }} />
    <Button title="Inverser le départ et l’arrivée" icon={ArrowDownUp} onPress={() => {
      reset(); setOrigin(destination); setDestination(origin); Keyboard.dismiss();
    }} />
    <PlaceField title="Arrivée" value={destination} personal onChange={(place) => { reset(); setDestination(place); }} />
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
      <Result key={`${item.arrival}/${item.boardings}/${item.departure}`} option={item} preferred={index === 0} timetable={plannedTimetable.current}
        origin={origin} destination={destination} />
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
