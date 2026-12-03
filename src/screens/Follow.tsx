import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, AppState, StyleSheet, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import {
  Accessibility, ArrowDown, ArrowLeft, ArrowRight, Check, Clock, Footprints, LocateFixed,
  MapPin, TrafficCone, TramFront, Trees, type LucideIcon,
} from 'lucide-react-native';
import { useFollow } from '../data/follow-state';
import { transferFootsteps, type Ride, type Walk } from '../data/journey';
import {
  path, ridingPosition, sharedPlatformDeparture, stagesFor, stopWindow, walkingAdvance, walkingInstructions, walkingLabels, type Stage,
} from '../data/navigation';
import { departures, getStop, rideVisits, type Point } from '../data/network';
import { predictions, type Prediction } from '../data/realtime';
import { useTransit } from '../data/state';
import { clock, nowSeconds } from '../data/time';
import { Badge, Button, Card, Chip, Empty, IconButton, Loading, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { lineColors, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { useQuery } from './shared';

const headings = { walk: 'À pied', platform: 'À quai', ride: 'À bord' };
const stageIcons = { walk: Footprints, platform: Clock, ride: TramFront };

function useReducedMotion() {
  const [reduced, setReduced] = useState(true);
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced);
    const listener = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => listener.remove();
  }, []);
  return reduced;
}

function AnimatedStage({ identity, children }: { identity: number; children: ReactNode }) {
  const progress = useRef(new Animated.Value(1)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    progress.setValue(0);
    const entrance = Animated.timing(progress, { toValue: 1, duration: 230, useNativeDriver: true });
    entrance.start();
    return () => entrance.stop();
  }, [identity, progress, reduced]);
  return <Animated.View style={[styles.stage, {
    opacity: reduced ? 1 : progress,
    transform: [{ translateY: reduced ? 0 : progress.interpolate({ inputRange: [0, 1], outputRange: [13, 0] }) }],
  }]}>{children}</Animated.View>;
}

function LiveDot({ color }: { color: string }) {
  const wave = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    const pulse = Animated.loop(Animated.timing(wave, { toValue: 1, duration: 1800, useNativeDriver: true }));
    pulse.start();
    return () => pulse.stop();
  }, [wave, reduced]);
  return <View style={styles.dotShell}>
    {!reduced ? <Animated.View style={[styles.dotWave, { backgroundColor: color,
      opacity: wave.interpolate({ inputRange: [0, 1], outputRange: [.55, 0] }),
      transform: [{ scale: wave.interpolate({ inputRange: [0, 1], outputRange: [.75, 2.15] }) }],
    }]} /> : null}
    <View style={[styles.dot, { backgroundColor: color }]} />
  </View>;
}

function Hero({ stage, label, title, detail, live, children }: {
  stage: Stage['kind']; label: string; title: string; detail?: string; live?: boolean; children?: ReactNode;
}) {
  const c = useColors();
  const Icon: LucideIcon = stageIcons[stage];
  const color = stage === 'walk' ? c.lavender : stage === 'platform' ? c.coral : c.lime;
  return <View style={[styles.hero, { backgroundColor: color }]}>
    <View pointerEvents="none" style={[styles.ring, { borderColor: c.popInk }]} />
    <View style={styles.heroRow}>
      <Type kind="small" style={[styles.grow, { color: c.popInk, fontWeight: '800' }]}>{label}</Type>
      <View style={[styles.heroIcon, { backgroundColor: c.popInk }]}><Icon size={25} color={color} /></View>
    </View>
    <Type kind="title" accessibilityRole="header" style={[styles.heroTitle, { color: c.popInk }]}>{title}</Type>
    {detail ? <View style={styles.tags}>
      {live ? <LiveDot color={c.popInk} /> : null}
      <Type kind="small" style={{ color: c.popInk }}>{detail}</Type>
    </View> : null}
    {children}
  </View>;
}

function WalkingMode({ leg, wheelchair }: { leg: Walk; wheelchair: boolean }) {
  const d = useTransit();
  const c = useColors();
  const follow = useFollow();
  const [tracking, setTracking] = useState(false);
  const [point, setPoint] = useState<Point>();
  const { value: transfer, failed } = useQuery(() => {
    if (leg.parts || !leg.fromStop || !leg.toStop || !d.network || !d.walking) return;
    return transferFootsteps(d.network.reader, d.walking, leg.fromStop, leg.toStop, wheelchair).then((value) => value ?? null);
  }, [d.network, d.walking, leg, wheelchair]);
  const parts = leg.parts ?? transfer?.parts ?? [];
  const trace = leg.trace ?? transfer?.trace ?? [];
  const steps = useMemo(() => walkingInstructions(parts), [parts]);
  const active = Math.min(follow.session?.walkInstruction ?? 0, Math.max(0, steps.length - 1));
  const current = steps[active];
  const advance = follow.setWalkInstruction;
  const advanceRef = useRef(advance);
  advanceRef.current = advance;

  useFocusEffect(useCallback(() => {
    if (!tracking) return;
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
      void Location.watchPositionAsync({ accuracy: Location.Accuracy.Balanced, distanceInterval: 8, timeInterval: 4000 }, (location) => {
        if (!active || attempt !== generation || (location.coords.accuracy ?? 100) > 40) return;
        const position = { lat: location.coords.latitude, lon: location.coords.longitude };
        setPoint(position);
        advanceRef.current((index) => walkingAdvance(steps, index, position));
      }).then((listener) => {
        if (active && attempt === generation) {
          subscription = listener;
          starting = false;
        } else listener.remove();
      }).catch(() => {
        if (active && attempt === generation) setTracking(false);
      });
    }
    const app = AppState.addEventListener('change', (state) => state === 'active' ? start() : stop());
    if (AppState.currentState === 'active') start();
    return () => { active = false; stop(); app.remove(); };
  }, [steps, tracking]));

  const unknown = wheelchair && (!parts.length || parts.some((item) => item.access !== 1 && item.meters > 3));
  const kindLabel = current?.turn ? walkingLabels[current.kind] : undefined;
  return <>
    <Hero stage="walk" label="À pied" title={current?.title ?? `Rejoindre ${leg.to}`}
      detail={current ? `${Math.round(current.meters)} m · vers ${leg.to}` : `${leg.meters} m · vers ${leg.to}`}>
      {kindLabel ? <Type kind="small" style={{ color: c.popInk }}>{kindLabel}</Type> : null}
      {wheelchair ? <View style={styles.tags}><Accessibility size={16} color={c.popInk} />
        <Type kind="small" style={{ color: c.popInk }}>Mode fauteuil</Type></View> : null}
    </Hero>
    {unknown ? <Warning text="L’accessibilité de certaines portions reste à vérifier sur place." /> : null}
    {trace.length ? <TransitMap center={current?.start ?? trace[0]} zoom={16} height={245}
      routes={[{ id: 'walk', path: trace, color: c.primary }]} position={point} /> : null}
    <View style={styles.tags}>
      <IconButton title={tracking ? 'Arrêter le suivi de position' : 'Suivre ma position à pied'} icon={LocateFixed} selected={tracking}
        onPress={() => tracking ? setTracking(false) : void d.locate((position) => {
          setPoint(position);
          setTracking(true);
        })} />
      <Type kind="small" muted>{tracking ? 'Suivi de position actif' : 'Position à la demande'}</Type>
    </View>
    {d.positionState === 'denied' || d.positionState === 'error'
      ? <Warning text="Position indisponible. Tu peux avancer manuellement dans les étapes." /> : null}
    {steps.length ? <Section title="Les indications à pied">
      <Card>{steps.map((step, index) => {
        const icon = step.kind === path.greenway ? Trees : step.kind >= path.crossing && step.kind !== path.stairs
          ? TrafficCone : step.turn === 'left' ? ArrowLeft : step.turn === 'right' ? ArrowRight : Footprints;
        const access = wheelchair ? step.access === 1 ? 'Accessibilité renseignée' : 'Accessibilité à vérifier' : undefined;
        return <Row key={index} icon={icon} divider={index > 0}
          title={step.title}
          subtitle={[`${Math.round(step.meters)} m`, step.turn ? walkingLabels[step.kind] : undefined, access].filter(Boolean).join(' · ')}
          onPress={() => follow.setWalkInstruction(index)}
          trailing={index === active ? <Chip tone="live">En cours</Chip> : index < active ? <Check size={17} color={c.primary} /> : undefined}
        />;
      })}</Card>
      {active < steps.length - 1 ? <Button title="Indication suivante" icon={ArrowDown} onPress={() => follow.setWalkInstruction(active + 1)} /> : null}
    </Section> : failed || transfer === null ? <Warning text="Les détails de cette portion ne sont pas disponibles." /> : !leg.parts && !transfer
      ? <Loading label="Chargement des indications piétonnes" /> : <Empty title="Continue jusqu’à ta destination" />}
  </>;
}

function departureCountdown(seconds: number) {
  if (seconds < 0) return 'Horaire dépassé';
  const rest = seconds % 60;
  return `${Math.floor(seconds / 60)}:${String(rest).padStart(2, '0')}`;
}

function PlatformMode({ ride, departure, wheelchair }: { ride: Ride; departure: Prediction; wheelchair: boolean }) {
  const d = useTransit();
  const [tick, setTick] = useState(nowSeconds);
  const line = d.lineById.get(ride.route);
  const { value: stop } = useQuery(() => d.network && getStop(d.network.reader, ride.boardStop), [d.network, ride.boardStop]);
  const { value: other } = useQuery(() => {
    const network = d.network;
    if (!network || departure.skipped) return;
    const target = Math.max(d.now, departure.time);
    const start = Math.max(d.now, target - 120);
    return departures(network.reader, network.info, [ride.boardStop], start, d.live.trip, undefined, (target + 125 - start) / 3600, 50, d.now)
      .then((list) => sharedPlatformDeparture(list, ride.route, ride.boardStop, target) ?? null);
  }, [d.network, d.now, d.live.trip, ride.boardStop, ride.route, departure.time, departure.skipped]);
  useEffect(() => {
    const interval = setInterval(() => setTick(nowSeconds()), 1000);
    return () => clearInterval(interval);
  }, []);
  const elapsed = Math.floor(departure.time - tick);
  return <>
    <Hero stage="platform" label="Sur le quai" title={departure.skipped ? 'Départ indisponible' : departureCountdown(elapsed)}
      live={departure.live && !departure.skipped} detail={departure.skipped ? 'Ce départ ne dessert plus ton quai.'
        : `${departure.live ? 'Temps réel' : 'Horaire théorique'} · ${clock(departure.time)}`}>
      <View style={styles.tags}>
        <Badge line={line} fallback={ride.route} />
        <Type style={styles.direction}>{`Vers ${ride.headsign || ride.to}`}</Type>
      </View>
    </Hero>
    <Section title="Ton quai">
      <Card><Row icon={MapPin} title={stop?.name ?? ride.from} subtitle={stop?.code ? `Code quai ${stop.code}` : `Direction ${ride.headsign || ride.to}`} /></Card>
      {wheelchair ? <Chip tone={ride.boardAccess === 1 ? 'live' : 'alert'}>{ride.boardAccess === 1 ? 'Quai signalé accessible' : 'Accessibilité du quai à vérifier'}</Chip> : null}
    </Section>
    {other ? <Section title="Attention, une autre ligne passe">
      <Card><Row leading={<Badge line={d.lineById.get(other.route)} fallback={other.route} />}
        title={other.headsign ? `Vers ${other.headsign}` : 'Autre départ au même quai'}
        subtitle={`Même quai · ${clock(other.time)} · ${other.live ? 'Temps réel' : 'Théorique'}`} /></Card>
      <Warning text={`Vérifie le numéro ${line?.name ?? ride.route} et le terminus avant de monter.`} />
    </Section> : null}
    {stop ? <TransitMap center={stop} height={216} zoom={17} stops={[stop]} /> : null}
  </>;
}

function TransportMode({ ride, wheelchair }: { ride: Ride; wheelchair: boolean }) {
  const d = useTransit();
  const c = useColors();
  const follow = useFollow();
  const line = d.lineById.get(ride.route);
  const lineColor = lineColors(line?.color);
  const { value: visits, failed } = useQuery(() => d.network && rideVisits(
    d.network.reader, ride.tripId, ride.boardSeq, ride.alightSeq, ride.epoch, ride.date, d.now, d.live.trip,
  ), [d.network, ride, d.now, d.live.trip]);
  const progress = ridingPosition(ride, visits ?? [], d.now, d.live.vehicle);
  const manual = follow.session?.rideOverride;
  const index = Math.min(Math.max(0, (visits?.length ?? 1) - 1), manual ?? progress.index);
  const current = visits?.[index];
  const shown = stopWindow(visits ?? [], index);
  const remaining = Math.max(0, (visits?.length ?? 1) - index - 1);
  const approaching = manual === undefined && progress.approaching;
  const next = visits?.[index + 1];
  const exitSkipped = !!visits?.at(-1)?.skipped;
  return <>
    <Hero stage="ride" label={line?.mode === 0 ? 'Dans le tram' : 'Dans le bus'}
      title={current?.name ?? ride.from}
      detail={manual !== undefined ? 'Arrêt sélectionné manuellement' : progress.live ? approaching && next ? `En approche de ${next.name}` : 'Position du véhicule en direct' : 'Progression estimée selon les horaires'}
      live={manual === undefined && progress.live}>
      <View style={styles.tags}><Badge line={line} fallback={ride.route} /><Type style={styles.direction}>{`Vers ${ride.headsign || ride.to}`}</Type></View>
    </Hero>
    <View style={[styles.exit, { backgroundColor: remaining <= 1 ? c.lime : c.lavender }]}>
      <MapPin size={22} color={c.popInk} />
      <View style={styles.grow}><Type kind="caption" style={{ color: c.popInk }}>{exitSkipped ? 'Arrêt de descente non desservi' : 'Descendre à'}</Type>
        <Type kind="heading" style={{ color: c.popInk }}>{ride.to}</Type>
        {current && !exitSkipped ? <Type kind="small" style={{ color: c.popInk }}>
          {remaining === 0 ? 'Arrêt de descente atteint selon le suivi' : `Dans ${remaining} arrêt${remaining > 1 ? 's' : ''}`}
        </Type> : null}
      </View>
    </View>
    {exitSkipped ? <Warning text="L’arrêt prévu est annoncé non desservi. Vérifie les indications à bord." /> : null}
    {wheelchair && (ride.vehicleAccess !== 1 || ride.alightAccess !== 1)
      ? <Warning text="L’accessibilité du véhicule ou du quai de descente reste à vérifier." /> : null}
    {failed ? <Warning text="Les arrêts du trajet sont indisponibles pour le moment." /> : !visits ? <Loading label="Chargement des arrêts du trajet" /> : null}
    {shown.length ? <Section title="Les arrêts devant toi">
      <Card><View style={styles.timeline}>
        {shown.map((visit, offset) => {
          const exit = visit.seq === ride.alightSeq;
          return <View key={visit.seq} style={[styles.visit, exit && { backgroundColor: c.lime }]}>
            <View style={styles.rail}>
              {offset > 0 ? <View style={[styles.railLine, styles.railAbove, { backgroundColor: lineColor.backgroundColor }]} /> : null}
              {offset < shown.length - 1 ? <View style={[styles.railLine, styles.railBelow, { backgroundColor: lineColor.backgroundColor }]} /> : null}
              {offset === 0 && progress.live && manual === undefined ? <LiveDot color={lineColor.backgroundColor} />
                : <View style={[styles.railDot, { borderColor: lineColor.backgroundColor, backgroundColor: exit ? c.popInk : offset === 0 ? lineColor.backgroundColor : c.surface }]} />}
            </View>
            <View style={styles.grow}><Type style={exit ? { color: c.popInk } : undefined}>{visit.name}</Type>
              {offset === 0 || exit || visit.skipped ? <Type kind="caption" muted={!exit} style={exit ? { color: c.popInk } : undefined}>
                {visit.skipped ? 'Non desservi' : exit ? 'Descendre ici' : 'Arrêt actuel'}
              </Type> : null}
            </View>
            {!visit.skipped ? <Type kind="small" muted={!exit} style={exit ? { color: c.popInk } : undefined}>{clock(visit.arrival)}</Type> : null}
          </View>;
        })}
      </View></Card>
      <View style={styles.tags}>
        {remaining ? <Chip onPress={() => follow.setRideOverride(index + 1)}>Avancer d’un arrêt</Chip> : null}
        {manual !== undefined && manual > 0 ? <Chip onPress={() => follow.setRideOverride(index - 1)}>Arrêt précédent</Chip> : null}
        {manual !== undefined ? <Chip onPress={() => follow.setRideOverride(undefined)}>Revenir au suivi automatique</Chip> : null}
      </View>
    </Section> : null}
  </>;
}

export function FollowScreen() {
  const d = useTransit();
  const follow = useFollow();
  const { session } = follow;
  const stages = session ? stagesFor(session.journey) : [];
  const current = session ? stages[session.index] : undefined;
  if (!session) return <Screen details>
    <PageTitle title="Suivi de trajet" back />
    <Empty title="Aucun trajet en cours" action="Choisir un itinéraire" onPress={() => router.replace('/journey')} />
  </Screen>;
  if (!current) return <Screen details>
    <PageTitle title="Arrivée" back />
    <Hero stage="walk" label="Trajet terminé" title="Bien arrivé !" />
    <Button title="Terminer le suivi" icon={Check} primary onPress={() => { follow.clear(); router.dismissTo('/'); }} />
  </Screen>;

  const departure = current.kind === 'platform'
    ? predictions(d.live.trip, d.now)(current.leg.tripId, current.leg.date, current.leg.boardSeq, current.leg.boardStop, current.leg.scheduledDeparture, 'departure')
    : null;
  const nextName = current.kind === 'walk' ? stages[session.index + 1]?.kind === 'platform' ? 'Je suis au quai' : 'J’ai terminé la marche'
    : current.kind === 'platform' ? 'Je suis à bord' : 'Je suis descendu';
  const footer = <View style={styles.footer}>
    {session.index > 0 ? <IconButton title="Revenir à l’étape précédente" icon={ArrowLeft} onPress={() => follow.goTo(session.index - 1)} /> : null}
    <View style={styles.grow}>
      {departure?.skipped ? <Button title="Chercher un autre départ" icon={ArrowRight} primary onPress={() => router.dismissTo('/journey')} />
        : <Button title={nextName} icon={ArrowRight} primary trailing onPress={() => follow.goTo(session.index + 1)} />}
    </View>
  </View>;
  return <Screen details footer={footer}>
    <PageTitle title="Suivi de trajet" subtitle={`Étape ${session.index + 1} sur ${stages.length}`} back />
    <View style={styles.tags} accessibilityLabel={`Mode ${headings[current.kind].toLowerCase()}`}>
      {(Object.keys(headings) as Stage['kind'][]).map((kind) =>
        <Chip key={kind} pressed={kind === current.kind}>{headings[kind]}</Chip>)}
    </View>
    <AnimatedStage identity={session.index}>
      {current.kind === 'walk'
        ? <WalkingMode key={session.index} leg={current.leg} wheelchair={!!session.journey.wheelchair} />
        : current.kind === 'platform'
          ? <PlatformMode key={session.index} ride={current.leg} departure={departure!} wheelchair={!!session.journey.wheelchair} />
          : <TransportMode key={session.index} ride={current.leg} wheelchair={!!session.journey.wheelchair} />}
    </AnimatedStage>
  </Screen>;
}

const styles = StyleSheet.create({
  stage: { gap: 18 },
  hero: { borderRadius: 28, padding: 18, gap: 11, overflow: 'hidden' },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  heroTitle: { fontSize: 41, letterSpacing: -1.6, fontVariant: ['tabular-nums'] },
  heroIcon: { width: 53, height: 53, borderRadius: 18, alignItems: 'center', justifyContent: 'center', transform: [{ rotate: '9deg' }] },
  ring: { position: 'absolute', width: 240, height: 240, borderRadius: 120, borderWidth: 18, right: -112, bottom: -132, opacity: .09 },
  rail: { width: 22, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  railLine: { position: 'absolute', width: 3 },
  railAbove: { top: -8, bottom: '50%' },
  railBelow: { top: '50%', bottom: -8 },
  railDot: { width: 13, height: 13, borderRadius: 7, borderWidth: 3 },
  dotShell: { width: 22, height: 22, justifyContent: 'center', alignItems: 'center' },
  dotWave: { position: 'absolute', width: 14, height: 14, borderRadius: 7 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  timeline: { paddingVertical: 5, paddingHorizontal: 8 },
  visit: { minHeight: 55, borderRadius: 15, paddingHorizontal: 7, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', gap: 9 },
  direction: { flex: 1, color: '#28153A' },
  exit: { borderRadius: 21, paddingHorizontal: 13, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 9 },
  footer: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  grow: { flex: 1, minWidth: 0 },
});
