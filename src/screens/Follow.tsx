import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Linking, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { orb, OrbButton, OrbitAction, OrbitText, useGlass } from '../ui/SatelliteUI';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Location from 'expo-location';
import {
  Accessibility, ArrowDown, ArrowLeft, ArrowRight, Check, ChevronUp, Clock, X, Footprints, List, Route as RouteIcon,
  LocateFixed, Map as MapIcon, MapPin, Radio, TramFront, UsersRound,
} from 'lucide-react-native';
import { useFollow } from '../data/follow-state';
import { transferFootsteps, type Ride, type Walk, type WalkPart } from '../data/journey';
import { lineFiveHeadsign } from '../data/line-five';
import {
  atSelectedPlatform, descentConfirmed, nextRideStop, observeRide, path, reachedOnFoot, reliableFix, ridingConfirmed, ridingPosition,
  sharedPlatformDeparture, stagesFor, stopWindow, walkingAdvance, walkingFrame, walkingInstructions,
  type LocationFix, type LocationPair, type Stage,
} from '../data/navigation';
import { angers, departures, getStop, meters, platforms, platformServices, rideVisits, tripTerminus } from '../data/network';
import { predictions, type Prediction } from '../data/realtime';
import { alightAlert } from '../data/alight-alert';
import { journeyDisruption, oneStopBefore } from '../data/trip-timing';
import { useTransit } from '../data/state';
import { stationFeatures, stationFrame } from '../data/station-plan';
import { clock, nowSeconds } from '../data/time';
import { Badge, Button, IconButton, Loading, Type, Warning } from '../ui/components';
import { routeTone, stroke, useColors } from '../ui/theme';
import { Satellite, useDialSize } from '../ui/Satellite';
import { SatelliteSky } from '../ui/SatelliteSky';
import { StationPlan } from '../ui/StationPlan';
import { TransitMap } from '../ui/TransitMap';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { useQuery } from './shared';
import { OccupancySheet } from './Occupancy';

const headings = { walk: 'À pied', platform: 'À quai', ride: 'À bord' };
const stageIcons = { walk: Footprints, platform: Clock, ride: TramFront };
const noParts: WalkPart[] = [];

function useJourneyLocation(enabled: boolean) {
  const [pair, setPair] = useState<LocationPair>();
  const [unavailable, setUnavailable] = useState(false);
  const requested = useRef(false);

  useFocusEffect(useCallback(() => {
    if (!enabled) return;
    let active = true;
    let starting = false;
    let generation = 0;
    let subscription: Location.LocationSubscription | undefined;
    function stop() {
      generation++;
      starting = false;
      subscription?.remove();
      subscription = undefined;
    }
    function start() {
      if (subscription || starting) return;
      starting = true;
      const attempt = ++generation;
      const track = async () => {
        let permission = await Location.getForegroundPermissionsAsync();
        if (!permission.granted && permission.canAskAgain && !requested.current) {
          requested.current = true;
          permission = await Location.requestForegroundPermissionsAsync();
        }
        if (!active || attempt !== generation) return;
        setUnavailable(!permission.granted);
        if (!permission.granted) { starting = false; return; }
        const listener = await Location.watchPositionAsync({ accuracy: Location.Accuracy.High, distanceInterval: 5, timeInterval: 4000 }, (location) => {
          if (!active || attempt !== generation) return;
          const { latitude: lat, longitude: lon, accuracy } = location.coords;
          const current: LocationFix = { lat, lon, accuracy: accuracy ?? 100, epoch: location.timestamp / 1000 };
          setPair((old) => old && old.current.epoch >= current.epoch ? old : { current, previous: old?.current });
        });
        if (active && attempt === generation) {
          subscription = listener;
          starting = false;
        } else listener.remove();
      };
      void track().catch(() => {
        if (active && attempt === generation) { starting = false; setUnavailable(true); }
      });
    }
    const app = AppState.addEventListener('change', (state) => state === 'active' ? start() : stop());
    if (AppState.currentState === 'active') start();
    return () => { active = false; stop(); app.remove(); };
  }, [enabled]));

  return { pair, unavailable };
}

function LiveDot({ color, reduced }: { color: string; reduced: boolean }) {
  const wave = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const pulse = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 1800, useNativeDriver: true }));
    pulse.start();
    return () => pulse.stop();
  }, [wave, reduced]);
  return <View style={styles.dotShell}>
    {!reduced ? <Animated.View style={[styles.wave, { backgroundColor: color,
      opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [.55, 0] }),
      transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [.75, 2.15] }) }],
    }]} /> : null}
    <View style={[styles.dot, { backgroundColor: color }]} />
  </View>;
}

const shortInstruction: Record<number, string> = {
  [path.road]: 'Tout droit',
  [path.sidewalk]: 'Suis le trottoir',
  [path.pedestrian]: 'Suis le chemin piéton',
  [path.greenway]: 'Suis la voie verte',
  [path.crossing]: 'Passage piéton',
  [path.signals]: 'Traversée à feux',
  [path.island]: 'Traversée avec îlot',
  [path.stairs]: 'Escaliers',
  [path.marked]: 'Passage piéton marqué',
};

type ModeProps = { pair?: LocationPair; reduced: boolean; recenter: number };

function WalkingMode({ leg, pair, reduced, recenter, platformNext }: ModeProps & { leg: Walk; platformNext: boolean }) {
  const d = useTransit();
  const c = useColors();
  const { session, setWalkInstruction, goTo } = useFollow();
  const timetable = session?.timetable ?? d.network;
  const wheelchair = !!session?.journey.wheelchair;
  const walking = session?.journey.walking;
  const [details, setDetails] = useState(false);
  const { value: transfer, failed } = useQuery(() => {
    if (leg.parts || !leg.fromStop || !leg.toStop || !timetable || !d.walking) return;
    return transferFootsteps(timetable.reader, d.walking, leg.fromStop, leg.toStop, wheelchair, walking).then((value) => value ?? null);
  }, [timetable, d.walking, leg, wheelchair, walking]);
  const { value: targetStop } = useQuery(() => timetable && !leg.trace?.length && leg.toStop
    ? getStop(timetable.reader, leg.toStop) : undefined, [timetable, leg.toStop, leg.trace?.length]);
  const parts = leg.parts ?? transfer?.parts ?? noParts;
  const trace = leg.trace ?? transfer?.trace ?? [];
  const steps = useMemo(() => walkingInstructions(parts), [parts]);
  const active = Math.min(session?.walkInstruction ?? 0, Math.max(0, steps.length - 1));
  const step = steps[active];
  const target = trace.at(-1) ?? targetStop;
  const now = Math.max(d.now, nowSeconds());
  const position = reliableFix(pair?.current, now) ? pair?.current : undefined;
  const positionCloseToStep = position && step && meters(position, step.start) < 550 ? position : undefined;

  useEffect(() => {
    if (!session || !target || !pair) return;
    if (reachedOnFoot(pair, target, now)) {
      goTo(session.index + 1);
    } else if (position) {
      const next = walkingAdvance(steps, active, position);
      if (next !== active) setWalkInstruction(next);
    }
  }, [session, target, pair, now, position, steps, active, goTo, setWalkInstruction]);

  const distance = step ? positionCloseToStep ? meters(positionCloseToStep, step.point) : step.meters : leg.meters;
  const cue = step?.turn ? step.title : step ? shortInstruction[step.kind] ?? step.title : `Vers ${leg.to}`;
  const frame = step ? walkingFrame(step, positionCloseToStep) : undefined;
  const noPath = !leg.parts && (failed || transfer === null);
  return <>
    <TransitMap fill center={trace[0] ?? target ?? angers} zoom={16} frame={frame} recenter={recenter} reducedMotion={reduced}
      position={position} routes={[
        { id: 'walk', path: trace, color: c.primary, width: 9, opacity: .73 },
        { id: 'walk-next', path: step?.trace ?? [], color: c.primary, width: 13 },
      ]} />
    <View style={[styles.walkSheet, { backgroundColor: c.lavender, borderColor: c.border }]}>
      <View style={styles.center}>
        <Type kind="title" style={[styles.largeNumber, { color: c.popInk }]}>{`${Math.round(distance)} m`}</Type>
        <Type kind="heading" style={[styles.centerText, { color: c.popInk }]}>{cue}</Type>
        {wheelchair && (!step || step.access !== 1)
          ? <Type kind="small" style={[styles.centerText, { color: c.popInk }]}>Accessibilité à vérifier</Type> : null}
        {noPath ? <Type kind="small" style={{ color: c.popInk }}>Guidage détaillé indisponible</Type> : null}
      </View>
      <View style={styles.actionRow}>
        {steps.length ? <IconButton title={details ? 'Masquer les indications' : 'Voir les indications'} icon={List} selected={details} onPress={() => setDetails(!details)} /> : null}
        <View style={styles.grow}>
          <Button title={platformNext ? 'Je suis arrivé' : 'Marche terminée'} icon={ArrowRight} trailing primary onPress={() => session && goTo(session.index + 1)} />
        </View>
      </View>
      {details && steps.length ? <ScrollView style={styles.instructions} showsVerticalScrollIndicator={false}>
        {steps.map((item, index) => <Button key={index} icon={index === active ? LocateFixed : Footprints}
          title={`${Math.round(item.meters)} m · ${item.title}`} primary={index === active} onPress={() => setWalkInstruction(index)} />)}
      </ScrollView> : null}
    </View>
  </>;
}

function countdown(seconds: number) {
  if (seconds < 0) return 'Horaire dépassé';
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function PlatformMode({ ride, pair, reduced }: ModeProps & { ride: Ride }) {
  const d = useTransit();
  const c = useColors();
  const { session, goTo, confirmPlatform } = useFollow();
  const timetable = session?.timetable ?? d.network;
  const [tick, setTick] = useState(nowSeconds);
  const [showPlan, setShowPlan] = useState(false);
  const line = d.lineById.get(ride.route);
  const tone = routeTone(line?.color, c.dark);
  const { value: station } = useQuery(() => {
    if (!timetable) return;
    return (async () => {
      const selected = await getStop(timetable.reader, ride.boardStop);
      if (!selected) return null;
      const bays = await platforms(timetable.reader, selected);
      const [routes, fallback] = await Promise.all([
        platformServices(timetable.reader, bays.map((bay) => bay.id)),
        ride.headsign.trim() ? null : tripTerminus(timetable.reader, ride.tripId),
      ]);
      const direction = ride.headsign.trim() || fallback?.name || 'Direction non renseignée';
      const signed = bays.map((bay) => {
        const services = routes.filter((item) => item.stop === bay.id);
        if (bay.id === selected.id) return { ...bay, direction, services };
        const pair = services.find((item) => item.route === ride.route && item.terminus && item.terminus !== direction)
          ?? services.find((item) => item.terminus);
        return { ...bay, direction: pair?.terminus || 'Autre quai', services };
      });
      return { selected: { ...selected, direction }, bays: signed };
    })();
  }, [timetable, ride.boardStop, ride.headsign, ride.route, ride.tripId]);
  const headsign = station?.selected.direction || ride.headsign.trim() || 'Direction non renseignée';
  const direction = lineFiveHeadsign(headsign)?.label ?? headsign;
  const { value: plan, failed: planFailed } = useQuery(() => station && d.walking
    ? stationFeatures(d.walking, stationFrame(station.selected, station.bays)) : undefined, [station, d.walking]);
  const now = Math.max(d.now, nowSeconds());
  const predicted = predictions(d.live.trip, now)(ride.tripId, ride.date, ride.boardSeq, ride.boardStop, ride.scheduledDeparture, 'departure');
  const ready = !!session?.platformReady;
  const { value: other } = useQuery(() => {
    if (!ready || !timetable || predicted.skipped) return;
    const target = Math.max(d.now, predicted.time);
    const start = Math.max(d.now, target - 120);
    return departures(timetable.reader, timetable.info, [ride.boardStop], start, d.live.trip, undefined, (target + 125 - start) / 3600, 50, d.now)
      .then((list) => sharedPlatformDeparture(list, ride.route, ride.boardStop, target) ?? null);
  }, [timetable, ready, d.now, d.live.trip, predicted.time, predicted.skipped, ride.boardStop, ride.route]);

  useEffect(() => {
    const interval = setInterval(() => setTick(nowSeconds()), 1000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!session || !station || predicted.skipped) return;
    if (!ready && atSelectedPlatform(pair, station.selected, station.bays.filter((bay) => bay.id !== station.selected.id), now)) {
      confirmPlatform(true);
    } else if (ready && ridingConfirmed(pair, ride, station.selected, d.live.vehicle, now)) {
      goTo(session.index + 1);
    }
  }, [session, station, predicted.skipped, ready, pair, now, ride, d.live.vehicle, confirmPlatform, goTo]);

  if (!ready || showPlan) {
    return <>
      <View style={[styles.planHeader, { backgroundColor: tone.fill, borderColor: c.border }]}>
        <Type kind="heading" style={[styles.centerText, { color: tone.ink }]}>{station?.selected.name ?? ride.from}</Type>
        <View style={styles.inline}><Badge line={line} fallback={ride.route} />
          <Type kind="small" style={[styles.centerText, styles.waitDirection, { color: tone.ink }]}>{direction}</Type>
        </View>
      </View>
      {station ? <StationPlan selected={station.selected} stops={station.bays} features={plan ?? []}
        position={reliableFix(pair?.current, now) ? pair?.current : undefined} />
        : <View style={styles.grow}>{station === null ? <Warning text="Plan indisponible" /> : <Loading label="Chargement du plan" />}</View>}
      {planFailed ? <Warning text="Les détails OpenStreetMap sont indisponibles pour cet arrêt." /> : null}
      <View style={[styles.bays, { backgroundColor: c.surface }]}>
        {!station ? <Type kind="small" muted>{station === null ? 'Plan indisponible' : 'Chargement des quais'}</Type> : <ScrollView
          style={styles.bayList} contentContainerStyle={styles.bayRows} showsVerticalScrollIndicator={false}>
          {[...station.bays].sort((a, b) => Number(b.id === ride.boardStop) - Number(a.id === ride.boardStop)).map((bay) => {
            const selected = bay.id === ride.boardStop;
            const matching = [...new Set([
              ...(selected ? [ride.route] : []),
              ...bay.services.filter((item) => item.terminus === bay.direction).map((item) => item.route),
            ])];
            const others = [...new Set(bay.services.map((item) => item.route))].filter((id) => !matching.includes(id));
            const badges = (ids: string[]) => ids.map((id) => {
              const route = d.lineById.get(id);
              const destinations = [...new Set(bay.services.filter((item) => item.route === id).flatMap((item) => item.terminus ? [item.terminus] : []))];
              const label = [`Ligne ${route?.name ?? id}`, ...destinations].join(', ');
              return <Badge key={id} line={route} fallback={id} compact label={label} />;
            });
            return <View key={bay.id} style={[styles.bay, { backgroundColor: selected ? c.lime : c.sunken }]}>
              <View style={styles.bayHead}>
                <Type kind="small" style={[styles.bayLabel, selected && { color: c.popInk, fontWeight: '800' }]}>
                  {lineFiveHeadsign(bay.direction)?.label ?? bay.direction}
                </Type>
                <View style={styles.bayRoutes}>{badges(matching)}</View>
                {selected ? <MapPin size={17} strokeWidth={stroke.activeIcon} color={c.popInk} /> : null}
              </View>
              {others.length ? <View style={styles.bayRoutes}>
                <Type kind="caption" style={{ color: selected ? c.popInk : c.muted }}>Autres lignes</Type>
                {badges(others)}
              </View> : null}
            </View>;
          })}
        </ScrollView>}
        <Button primary icon={Check} trailing title={ready ? 'Retour au départ' : 'Je suis au bon quai'} onPress={() => {
          confirmPlatform(true);
          setShowPlan(false);
        }} />
      </View>
    </>;
  }
  return <View style={styles.waiting}>
    <View style={styles.waitMain}>
      <View style={[styles.timer, { backgroundColor: tone.fill, borderColor: c.border }]}>
        <Type kind="title" accessibilityRole="header" style={[styles.timerText, { color: tone.ink }]}>
          {predicted.skipped ? 'Départ indisponible' : countdown(Math.floor(predicted.time - tick))}
        </Type>
        {!predicted.skipped ? <View style={styles.inline}>
          {predicted.live ? <LiveDot color={tone.ink} reduced={reduced} /> : null}
          <Type kind="small" style={{ color: tone.ink }}>{`${predicted.live ? 'Temps réel' : 'Théorique'} · ${clock(predicted.time)}`}</Type>
        </View> : null}
      </View>
      <View style={styles.inline}><Badge line={line} fallback={ride.route} />
        <Type kind="heading" style={styles.waitDirection}>{direction}</Type>
      </View>
      {other ? <View style={[styles.other, { backgroundColor: c.alertBg }]}>
        <Badge line={d.lineById.get(other.route)} fallback={other.route} />
        <View style={styles.grow}><Type kind="small" style={{ color: c.alert }}>Autre ligne au même quai</Type>
          <Type style={{ color: c.alert }}>{clock(other.time)} · {other.live ? 'Direct' : 'Prévu'}</Type>
        </View>
      </View> : null}
    </View>
    <View style={styles.actionRow}>
      <IconButton title="Revoir le plan des quais" icon={MapIcon} onPress={() => setShowPlan(true)} />
      <View style={styles.grow}>{predicted.skipped
        ? null
        : <Button title="Je suis à bord" icon={ArrowRight} trailing primary onPress={() => session && goTo(session.index + 1)} />}
      </View>
    </View>
  </View>;
}

function TransportMode({ ride, pair, reduced, unavailable }: ModeProps & { ride: Ride; unavailable: boolean }) {
  const glass = useGlass();
  const insets = useSafeAreaInsets();
  const d = useTransit();
  const c = useColors();
  const { session, setRideOverride, setRideObservation, goTo } = useFollow();
  const timetable = session?.timetable ?? d.network;
  const line = d.lineById.get(ride.route);
  const tone = routeTone(line?.color, c.dark);
  const tint = tone.rail;
  const now = Math.max(d.now, nowSeconds());
  const [occupancy, setOccupancy] = useState(false);
  const { value: visits, failed } = useQuery(() => timetable && rideVisits(
    timetable.reader, ride.tripId, ride.boardSeq, ride.alightSeq, ride.epoch, ride.date, d.now, d.live.trip,
  ), [timetable, ride, d.now, d.live.trip]);
  const stops = visits ?? [];
  const manual = session?.rideOverride;
  const saved = session?.rideObservation;
  const observation = manual === undefined ? observeRide(ride, stops, pair, now, d.live.vehicle, saved) : undefined;
  const progress = ridingPosition(ride, stops, now, d.live.vehicle, observation ?? saved);
  const index = Math.min(Math.max(0, stops.length - 1), manual ?? progress.index);
  const next = nextRideStop(stops, index);
  const travelling = manual === undefined && progress.approaching && next >= 0;
  const remaining = stops.slice(index + 1).filter((stop) => !stop.skipped).length;
  const exit = stops.at(-1);
  const shown = stopWindow(stops, index);
  const omitted = stops.length - index - shown.length;
  const size = useDialSize();
  const { fontScale, height } = useWindowDimensions();
  const [expanded, setExpanded] = useState(false);
  const target = stops[travelling ? next : index];
  const canShowDial = target && exit && !exit.skipped && !target.skipped && fontScale <= 1.25 &&
    height >= 655 && target.name.length <= 24;
  const total = stops.filter(stop => !stop.skipped).length - 1;
  const fraction = total > 0 ? (total - remaining + (travelling ? .5 : 0)) / total : 0;


  useEffect(() => {
    if (session && exit?.seq === ride.alightSeq && descentConfirmed(pair, ride, exit, d.live.vehicle, now)) goTo(session.index + 1);
    else if (observation) setRideObservation(observation);
  }, [session, exit, pair, ride, d.live.vehicle, now, goTo, observation, setRideObservation]);
  useEffect(() => {
    if (session && d.prefs.alight && now >= ride.departure - 30 && oneStopBefore(stops, index, ride.alightSeq)) {
      void alightAlert(session, ride.to, d.prefs.alight).catch(() => {});
    }
  }, [session, d.prefs.alight, stops, index, ride.alightSeq, ride.departure, ride.to, now]);

  const alight = () => session && goTo(session.index + 1);
  if (canShowDial && !expanded) {
    const compact = size < 310;
    const after = stops[nextRideStop(stops, travelling ? next : index)];
    const direction = lineFiveHeadsign(ride.headsign)?.label ?? (ride.headsign || ride.to);
    const label = target.name.replace(/^([^ -]{4,8}-)([^ -]{3,8})$/, '$1\n$2');
    const textSize = size * (target.name.length > 16 ? .083 : target.name.length > 12 ? .102 : .13);
    return <>
      <ScrollView style={styles.grow} contentContainerStyle={styles.orbit}>
        <Pressable style={[orb.row, orb.glass, glass, styles.ridePill, compact && { marginBottom: 5 }]} onPress={() => setExpanded(true)}
          accessibilityRole="button" accessibilityLabel={`Direction ${direction}, ${manual !== undefined ? 'suivi manuel' : progress.live ? 'en direct' : 'estimé'}. Options de suivi`}>
          <Badge size={30} line={line} fallback={ride.route} />
          <OrbitText numberOfLines={2} style={{ flexShrink: 1 }}>{direction}</OrbitText>
          {manual !== undefined && <OrbitText size={13}>Manuel</OrbitText>}
        </Pressable>
        <Satellite size={size} progress={fraction}>
          <OrbitText face="heavy" size={size * .052} style={{ color: c.primary }}>{travelling ? 'En route vers' : 'Arrêt actuel'}</OrbitText>
          <OrbitText face="display" accessibilityLiveRegion="polite" numberOfLines={3} adjustsFontSizeToFit
            size={textSize} style={[styles.centerText, { lineHeight: Math.ceil(textSize * .98), marginVertical: 12 }]}>{label}</OrbitText>
          <OrbitText size={size * .052} face="heavy">{clock(target.arrival)}</OrbitText>
        </Satellite>
        <Pressable style={[orb.glass, glass, styles.exitCard, compact && { padding: 13, marginTop: 8 }]} accessibilityRole="button" accessibilityHint="Voir les arrêts et les options de suivi"
          onPress={() => setExpanded(true)}>
          <View style={orb.row}>
            <OrbitText size={compact ? 15 : 17} style={orb.grow}>{remaining ? `Descente dans ${remaining} arrêt${remaining > 1 ? 's' : ''}` : 'Descendre ici'}</OrbitText>
            <OrbitText face="display" size={22} style={{ color: c.primary }}>{clock(exit.arrival)}</OrbitText>
          </View>
          <OrbitText face="display" size={compact ? 20 : 22} style={{ marginTop: 11, marginBottom: compact ? 11 : 18 }}>{exit.name}</OrbitText>
          <View style={[orb.row, orb.divider, { paddingTop: 15 }]}>
            <List size={20} color={c.ink} />
            <OrbitText style={orb.grow}>{after ? `Ensuite · ${after.name}` : 'Voir les arrêts'}</OrbitText>
            <ChevronUp size={20} color={c.ink} />
          </View>
        </Pressable>
      </ScrollView>
      <OrbitAction title="Je suis descendu" onPress={alight} icon={Check}
        style={{ marginHorizontal: 20, marginTop: 8, marginBottom: Math.max(6, 26 - insets.bottom) }} />
    </>;
  }
  return <>
    <View style={[styles.rideHead, { backgroundColor: c.surface + 'E5', borderColor: c.border }]}>
      <Badge line={line} fallback={ride.route} />
      <View style={styles.grow}><Type kind="heading" style={[styles.centerText, { color: c.ink }]}>
        {lineFiveHeadsign(ride.headsign)?.label ?? (ride.headsign || ride.to)}
      </Type>
        <View style={styles.inline}>
          {progress.live && manual === undefined ? <LiveDot color={c.ink} reduced={reduced} /> : null}
          <Type kind="caption" style={{ color: c.ink }}>{manual !== undefined ? 'Manuel' : progress.live ? 'Direct' : 'Estimé'}</Type>
        </View>
      </View>
      {manual === undefined ? next >= 0 ? <IconButton title="Indiquer l’arrêt suivant" icon={ArrowDown}
        onPress={() => setRideOverride(next)} /> : null
        : <IconButton title="Revenir au suivi automatique" icon={LocateFixed} onPress={() => setRideOverride(undefined)} />}
    </View>
    {exit?.skipped ? <Warning text="L’arrêt de descente est annoncé non desservi." /> : null}
    <ScrollView key={index} style={styles.grow} contentContainerStyle={styles.timeline}>
      <View style={styles.inline}>
        <Button title="Suivi en direct" icon={Radio} onPress={() => router.push('/live-settings')} />
        {unavailable && <IconButton title="Activer la localisation dans les réglages" icon={LocateFixed} onPress={() => void Linking.openSettings()} />}
      </View>
      {canShowDial ? <Button title="Revenir au cadran" icon={Clock} onPress={() => setExpanded(false)} /> : null}
      {shown.length ? shown.map((visit, offset) => {
        const destination = visit.seq === ride.alightSeq;
        const current = offset === 0;
        const focus = travelling ? visit.seq === stops[next]?.seq : current;
        const liveStop = focus && !travelling && progress.live && manual === undefined;
        const note = visit.skipped ? 'Non desservi' : focus && travelling
          ? destination ? 'En route · Descendre au prochain arrêt' : 'En route vers cet arrêt'
          : destination ? 'Descendre ici' : focus ? 'Arrêt actuel' : current ? 'Dernier arrêt' : undefined;
        return <Fragment key={visit.seq}>
          {omitted > 0 && offset === shown.length - 1 ? <View accessible
            accessibilityLabel={`${omitted} arrêt${omitted > 1 ? 's' : ''} intermédiaire${omitted > 1 ? 's' : ''}`}
            style={styles.rideGap}>
            {[0, 1, 2].map((dash) => <View key={dash} style={[styles.rideDash, { backgroundColor: tint }]} />)}
          </View> : null}
          <View style={[styles.visit, focus && styles.currentVisit,
            destination ? { backgroundColor: tone.fill } : focus && { backgroundColor: tone.soft }]}>
            <View style={styles.rail}>
              {offset > 0 ? <View style={[styles.railLine, styles.railAbove, { backgroundColor: tint }]} /> : null}
              {offset < shown.length - 1 ? <View style={[styles.railLine, styles.railBelow, { backgroundColor: tint }]} /> : null}
              <View style={[styles.railDot, focus && styles.currentDot, {
                borderColor: tint, backgroundColor: destination ? tone.ink : c.surface,
              }]}>
                {liveStop ? <LiveDot color={tint} reduced={reduced} /> : null}
                {focus && !travelling && !liveStop ? <View style={[styles.railCore, { backgroundColor: tint }]} /> : null}
              </View>
              {current && travelling ? <View style={[styles.railTravel, { backgroundColor: c.surface, borderColor: tint }]}>
                <LiveDot color={tint} reduced={reduced || !progress.live} />
              </View> : null}
            </View>
            <BounceIn identity={focus ? 'focus' : 'stop'} reduced={reduced || !focus} style={styles.grow}>
              <Type kind="heading" accessibilityLiveRegion={focus ? 'polite' : 'none'} style={[styles.visitName, destination && styles.destinationName, focus && styles.currentName,
                destination && { color: tone.ink }]}>{visit.name}</Type>
              {note ? <Type kind="small" muted={!destination} style={[styles.visitNote, destination && { color: tone.ink }]}>{note}</Type> : null}
            </BounceIn>
            {!visit.skipped ? <Type kind="small" muted={!destination} style={[styles.visitTime, destination && { color: tone.ink }]}>{clock(visit.arrival)}</Type> : null}
          </View>
        </Fragment>;
      }) : failed || visits ? <Warning text="La liste des arrêts est indisponible." /> : <Loading label="Chargement des arrêts" />}
    </ScrollView>
    <View style={[styles.rideExit, { backgroundColor: c.surface + 'DE', borderColor: c.border }]}>
      <MapPin size={21} strokeWidth={stroke.activeIcon} color={c.ink} />
      <Type kind="body" style={styles.grow}>{remaining && !exit?.skipped
        ? `Descendre dans ${remaining} arrêt${remaining > 1 ? 's' : ''}` : ride.to}</Type>
      <IconButton title="Signaler l’affluence à bord" icon={UsersRound} onPress={() => setOccupancy(true)} />
      <IconButton title="Je suis descendu" onPress={alight} icon={Check} />
    </View>
    {occupancy ? <OccupancySheet run={{ trip: ride.tripId, date: ride.date, route: ride.route }}
      title={ride.headsign || ride.to} canReport={now >= ride.departure - 120 && now <= ride.arrival + 360}
      onClose={() => setOccupancy(false)} /> : null}
  </>;
}

export function FollowScreen() {
  const c = useColors();
  const { lineById, live, now, network } = useTransit();
  const follow = useFollow();
  const { session } = follow;
  const stages = session ? stagesFor(session.journey) : [];
  const stage = session ? stages[session.index] : undefined;
  const { pair, unavailable } = useJourneyLocation(!!stage);
  const reduced = useReducedMotion();
  const [recenter, setRecenter] = useState(0);
  const Icon = stage ? stageIcons[stage.kind] : Check;
  const tone = stage && stage.kind !== 'walk' ? routeTone(lineById.get(stage.leg.route)?.color, c.dark) : null;
  const color = stage?.kind === 'ride' ? c.action : stage?.kind === 'walk' ? c.turquoise : tone?.fill ?? c.lime;
  const modeInk = stage?.kind === 'ride' ? c.actionInk : tone?.ink ?? c.popInk;
  const mode = { pair, reduced, recenter };
  const disruption = session && journeyDisruption(session, live.trip, now);
  const [replanError, setReplanError] = useState(false);

  async function replan() {
    if (!session || !stage) return;
    const timetable = session.timetable ?? network;
    try {
      const location = reliableFix(pair?.current, now) ? pair?.current : undefined;
      const id = stage.kind === 'walk' ? stage.leg.fromStop : stage.kind === 'ride'
        ? undefined : stage.leg.boardStop;
      const nearby = id && timetable ? await getStop(timetable.reader, id) : undefined;
      const origin = location && stage.kind !== 'ride' ? { ...location, name: 'Ma position' }
        : nearby ? { ...nearby, stop: nearby.id } : undefined;
      let stop = location && stage.kind !== 'ride' ? undefined : nearby?.id;
      if (stage.kind === 'ride' && timetable) {
        const leg = stage.leg;
        const visits = await rideVisits(timetable.reader, leg.tripId, leg.boardSeq, leg.alightSeq, leg.epoch, leg.date, now, live.trip);
        const progress = ridingPosition(leg, visits, now, live.vehicle, session.rideObservation);
        const next = nextRideStop(visits, session.rideOverride ?? progress.index);
        stop = (progress.approaching && next >= 0 ? visits[next] : visits[session.rideOverride ?? progress.index])?.id;
      }
      router.push({ pathname: '/journey', params: { replan: session.id, ...(stop ? { stop } : {}),
        ...(origin && !stop ? { fromLat: String(origin.lat), fromLon: String(origin.lon) } : {}) } });
    } catch { setReplanError(true); }
  }

  const previous = () => {
    if (session && session.index > 0 && stage) follow.goTo(session.index - 1);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const backTitle = session && session.index > 0 && stage ? 'Étape précédente' : 'Revenir';
  return <SafeAreaView style={[styles.screen, { backgroundColor: c.bg }]}>
    {stage?.kind === 'ride' ? <>
      <SatelliteSky />
      <View style={[orb.header, { paddingLeft: 9, paddingRight: 20, gap: 2 }]}>
        <OrbButton plain title={backTitle} icon={ArrowLeft} onPress={previous} />
        <OrbitText face="heavy" size={21} accessibilityRole="header" style={orb.grow}>À bord</OrbitText>
        <OrbButton title="Réduire le suivi" icon={X} onPress={() => router.dismissTo('/')} />
      </View>
    </> : <View style={styles.header}>
      <IconButton title={backTitle} icon={ArrowLeft} onPress={previous} />
      <View style={[styles.mode, { backgroundColor: color }]}>
        <Icon size={18} strokeWidth={stroke.icon} color={modeInk} />
        <Type kind="body" style={{ color: modeInk, flexShrink: 1 }}>{stage ? headings[stage.kind] : session ? 'Arrivée' : 'Suivi'}</Type>
        {stage && session ? <Type kind="caption" style={{ color: modeInk }}>{session.index + 1}/{stages.length}</Type> : null}
      </View>
      {stage ? <View style={styles.headerActions}>
        {unavailable || stage.kind === 'walk' ? <IconButton title={unavailable ? 'Activer la localisation dans les réglages' : 'Recentrer la vue'}
          icon={LocateFixed} onPress={() => unavailable ? void Linking.openSettings() : setRecenter(recenter + 1)} /> : null}
        <IconButton title="Suivi en direct" icon={Radio} selected={session?.liveMode !== 'off'} onPress={() => router.push('/live-settings')} />
      </View> : <View style={styles.headerSpace} />}
    </View>}
    {disruption && stage ? <View style={styles.alternative}>
      <Warning text={disruption} />
      <Button title="Chercher un plan B" icon={RouteIcon} onPress={() => void replan()} />
      {replanError ? <Warning text="Le point de départ n’a pas pu être déterminé. Réessaie." /> : null}
    </View> : null}
    {!stage ? <View style={styles.finish}>
      <Type kind="title" style={styles.centerText}>{session ? 'Bien arrivé !' : 'Aucun trajet en cours'}</Type>
      <Button primary icon={session ? Check : ArrowRight} title={session ? 'Terminer le suivi' : 'Choisir un itinéraire'}
        onPress={() => { void follow.clear().then(() => router.dismissTo(session ? '/' : '/journey')).catch(() => {}); }} />
    </View> : <BounceIn identity={session!.index} reduced={reduced} style={styles.grow}>
      {stage.kind === 'walk' ? <WalkingMode key={session!.index} leg={stage.leg}
        platformNext={stages[session!.index + 1]?.kind === 'platform'} {...mode} />
        : stage.kind === 'platform' ? <PlatformMode key={session!.index} ride={stage.leg} {...mode} />
          : <TransportMode unavailable={unavailable} key={session!.index} ride={stage.leg} {...mode} />}
    </BounceIn>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 15, paddingVertical: 8, gap: 8 },
  headerSpace: { width: 44 },
  headerActions: { flexDirection: 'row', gap: 5 },
  mode: { flexShrink: 1, flexWrap: 'wrap', flexDirection: 'row', alignItems: 'center', borderRadius: 24, paddingHorizontal: 14, paddingVertical: 8, gap: 7 },
  grow: { flex: 1, minWidth: 0 },
  center: { alignItems: 'center', gap: 3 },
  centerText: { textAlign: 'center' },
  walkSheet: { marginHorizontal: 12, marginTop: 9, padding: 14, borderRadius: 25, borderWidth: stroke.border, gap: 12 },
  largeNumber: { fontSize: 45, letterSpacing: -1.7, fontVariant: ['tabular-nums'] },
  instructions: { maxHeight: 150 },
  actionRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  inline: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 8 },
  planHeader: { alignItems: 'center', gap: 6, marginHorizontal: 13, marginBottom: 8, padding: 11, borderRadius: 20, borderWidth: stroke.border },
  bays: { padding: 11, marginHorizontal: 12, marginTop: 8, borderRadius: 20, gap: 8 },
  bayList: { maxHeight: 190 },
  bayRows: { gap: 6 },
  bay: { paddingHorizontal: 9, paddingVertical: 6, borderRadius: 11, gap: 5 },
  bayHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  bayLabel: { flex: 1, minWidth: 0, fontWeight: '700' },
  bayRoutes: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, maxWidth: '100%' },
  waiting: { flex: 1, justifyContent: 'space-between', padding: 16 },
  waitMain: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  timer: { width: '100%', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 23, borderRadius: 30, borderWidth: stroke.border, gap: 9 },
  timerText: { fontSize: 61, textAlign: 'center', fontVariant: ['tabular-nums'], letterSpacing: -3 },
  waitDirection: { textAlign: 'center', flexShrink: 1 },
  other: { flexDirection: 'row', alignItems: 'center', gap: 10, width: '100%', padding: 11, borderRadius: 17 },
  dotShell: { width: 20, height: 20, justifyContent: 'center', alignItems: 'center' },
  wave: { position: 'absolute', width: 14, height: 14, borderRadius: 7 },
  dot: { width: 11, height: 11, borderRadius: 6 },
  rideHead: { flexDirection: 'row', alignItems: 'center', marginHorizontal: 12, padding: 10, borderRadius: 20, borderWidth: stroke.border, gap: 8 },
  orbit: { alignItems: 'center', paddingHorizontal: 20, paddingTop: 6, paddingBottom: 8 },
  ridePill: { paddingVertical: 8, paddingHorizontal: 18, marginBottom: 12, maxWidth: '100%' },
  exitCard: { padding: 17, marginTop: 24, width: '100%', maxWidth: 540 },
  timeline: { paddingHorizontal: 12, paddingVertical: 9 },
  rideGap: { alignItems: 'center', alignSelf: 'flex-start', marginLeft: 9, width: 40, gap: 5, paddingVertical: 6 },
  rideDash: { width: stroke.timeline, height: 7, borderRadius: 3.5 },
  visit: { minHeight: 66, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 9, paddingVertical: 9, borderRadius: 18, gap: 12 },
  currentVisit: { minHeight: 88 },
  visitName: { fontSize: 22, letterSpacing: -.45 },
  currentName: { fontSize: 31, letterSpacing: -1 },
  destinationName: { fontSize: 26, letterSpacing: -.65 },
  visitNote: { fontWeight: '800' },
  visitTime: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  rail: { width: 40, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  railLine: { position: 'absolute', width: stroke.timeline },
  railAbove: { top: -9, bottom: '50%' },
  railBelow: { top: '50%', bottom: -9 },
  railDot: { width: 27, height: 27, borderRadius: 14, borderWidth: 6, alignItems: 'center', justifyContent: 'center' },
  currentDot: { width: 37, height: 37, borderRadius: 19, borderWidth: 7 },
  railTravel: { position: 'absolute', bottom: -7, width: 24, height: 24, borderRadius: 12, borderWidth: 2,
    alignItems: 'center', justifyContent: 'center' },
  railCore: { width: 11, height: 11, borderRadius: 6 },
  rideExit: { flexDirection: 'row', alignItems: 'center', padding: 10, marginHorizontal: 12, borderRadius: 19, borderWidth: stroke.border, gap: 10 },
  finish: { flex: 1, justifyContent: 'center', padding: 20, gap: 18 },
  alternative: { paddingHorizontal: 12, paddingBottom: 8, gap: 6 },
});
