import { memo, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { PetitTram } from '../ui/PetitTram';
import { ArrowRight, Check, Pencil, Search, Star, TramFront, X } from 'lucide-react-native';
import { categories, schoolLines } from '../data/gtfs';
import { angers, around, departures, lineTitle, matchingLines, meters, type Route } from '../data/network';
import { useTransit } from '../data/state';
import { Badge, Chip, ChipRail, Empty, Field, Loading, NetworkError, Screen, Section, Type } from '../ui/components';
import { BounceIn, usePressBounce, useReducedMotion } from '../ui/motion';
import { routeTone, useColors } from '../ui/theme';
import { useDialSize } from '../ui/Satellite';
import { countdown } from '../data/satellite';
import { orb, OrbButton, OrbitText, useGlass } from '../ui/SatelliteUI';
import { linePage, useQuery } from './shared';

const LineTile = memo(function LineTile({ line, favorite, edit }: { line: Route; favorite: boolean; edit?: () => void }) {
  const c = useColors();
  const bounce = usePressBounce();
  const title = lineTitle(line);
  return <Animated.View style={[styles.tile, line.mode === 0 && styles.tram, line.mode === 2 && styles.wide, bounce.style]}>
    <Pressable accessibilityRole="button" accessibilityLabel={edit ? `${favorite ? 'Retirer' : 'Ajouter'} ${title} ${favorite ? 'des' : 'aux'} favoris` : favorite ? `${title}, favorite` : title}
      onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut} onPress={edit ?? (() => linePage(line.id))}
      style={[styles.link, line.mode === 0 && styles.tramLink, { backgroundColor: routeTone(line.color, c.dark).soft }]}>
      <Badge line={line} />
      <Type style={line.mode === 0 ? styles.tramTitle : styles.name}>{title}</Type>
      {favorite || edit ? <Star style={styles.star} size={14} color={c.ink} fill={favorite ? c.ink : 'none'} /> : null}
    </Pressable>
  </Animated.View>;
});

function LineOrbit({ routes }: { routes: Route[] }) {
  const { network, now, live, position } = useTransit();
  const c = useColors();
  const glass = useGlass();
  const [picked, setPicked] = useState<string>();
  const active = routes.find(line => line.id === picked) ?? routes[0];
  const center = position && meters(position, angers) < 34_000 ? position : angers;
  const area = `${center.lat}/${center.lon}`;
  const { value: zone } = useQuery(() => network && around(network.reader, center, 1200)
    .then(stops => ({ area, stops: stops.slice(0, 36) })), [network, area]);
  const { value: board } = useQuery(async () => {
    if (!network || !zone || zone.area !== area) return;
    const departuresHere = await departures(network.reader, network.info, zone.stops.map(stop => stop.id),
      now, live.trip, active.id, 2, 60);
    const closest = zone.stops.find(stop => departuresHere.some(item => item.stop === stop.id));
    const first = departuresHere.find(item => item.stopName === closest?.name);
    return { area, line: active.id, first };
  }, [network, zone, area, now, live.trip, active.id]);
  const departure = board?.area === area && board.line === active.id ? board.first : undefined;
  const size = useDialSize();
  const compact = size < 310;
  const bubble = Math.max(60, size * 81 / 330);
  const radius = size * 141 / 330;
  const frame = radius * 2 + bubble;
  const overhang = (frame - size) / 2;
  const title = lineTitle(active);
  return <>
    <View style={[styles.orbit, { width: frame, height: frame, marginTop: compact ? 12 : 42 - overhang, marginBottom: compact ? 12 : 39 - overhang }]}>
      <Svg width={frame} height={frame} style={StyleSheet.absoluteFill}>
        <Circle cx={frame / 2} cy={frame / 2} r={radius} fill={c.dark ? '#150C432E' : '#FFFFFF28'} stroke={c.dark ? '#B7BBFF85' : '#FFFFFF99'} strokeWidth={size * 16 / 330} />
        {Array.from({ length: 12 }, (_, i) => <Circle key={i} fill="white" r={size * 5.6 / 330}
          cx={frame / 2 + radius * Math.sin(i * Math.PI / 6)} cy={frame / 2 - radius * Math.cos(i * Math.PI / 6)} />)}
      </Svg>
      <PetitTram size={size * 119 / 330} tilt={9} />
      {routes.map((line, i) => {
        const angle = 2 * Math.PI * i / routes.length;
        const selected = active === line;
        return <Pressable key={line.id} accessibilityRole="button" accessibilityLabel={lineTitle(line)}
          accessibilityState={{ selected }} onPress={() => setPicked(line.id)}
          style={({ pressed }) => [orb.glass, glass, styles.satellite, {
            left: radius + radius * Math.sin(angle), top: radius - radius * Math.cos(angle),
            width: bubble, height: bubble, opacity: pressed ? .7 : 1,
          }, selected && { borderColor: c.dark ? c.action : '#FFFFFF', backgroundColor: c.dark ? c.sunken : '#FFFFFFD9' }]}>
          <Badge line={line} size={Math.round(bubble * 36 / 81)} />
          <OrbitText face="heavy" size={Math.max(10, Math.min(13, bubble / 5.9))} numberOfLines={1} adjustsFontSizeToFit>{lineTitle(line)}</OrbitText>
        </Pressable>;
      })}
    </View>
    <Pressable accessibilityRole="button" onPress={() => linePage(active.id)}
      style={[orb.row, orb.glass, glass, { padding: compact ? 11 : 17 }]}>
      <Badge line={active} size={42} />
      <View style={orb.grow}>
        <OrbitText face="display" size={22}>{title}</OrbitText>
        <OrbitText size={13} numberOfLines={2} accessibilityLiveRegion="polite">
          {departure ? `${departure.stopName} · ${departure.time > now ? 'dans ' : ''}${countdown(departure.time, now)}` : 'Voir les horaires'}
        </OrbitText>
      </View>
      <View style={[orb.circle, { backgroundColor: c.action }]}><ArrowRight size={22} color={c.actionInk} /></View>
    </Pressable>
  </>;
}

const tabs = ['Favoris', 'Tram', 'Bus', 'TER'] as const;
type Tab = typeof tabs[number];
const mode = (line: Route) => line.mode === 0 ? 'Tram' : line.mode === 2 ? 'TER' : 'Bus';

export function Lines() {
  const { lines, prefs, network, loadError, toggle } = useTransit();
  const c = useColors();
  const glass = useGlass();
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState(false);
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState<Tab>();
  const [category, setCategory] = useState<string>();
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const visible = useMemo(() => lines.filter(line => prefs.showSchoolLines || line.category !== schoolLines),
    [lines, prefs.showSchoolLines]);
  const favorites = prefs.lines.flatMap(id => visible.filter(line => line.id === id));
  const selected = tab ?? (favorites.length ? 'Favoris' : 'Tram');
  const groups = categories.filter(name => visible.some(line => line.category === name));
  const all = search || editing;
  const shown = all ? matchingLines(visible, query) : selected === 'Favoris' ? favorites :
    visible.filter(line => mode(line) === selected && (!category || category === line.category));
  const orbit = (selected === 'Favoris' || selected === 'Tram') && !all && fontScale <= 1.2 && width >= 300
    ? shown.filter(line => line.mode !== 2 && line.name.length <= 4).slice(0, 6) : [];
  const rest = shown.filter(line => !orbit.includes(line));
  const organize = () => { setTab('Favoris'); setEditing(!editing); setQuery(''); setSearch(false); };
  return <Screen satellite>
    <View style={orb.header}>
      <TramFront size={23} strokeWidth={2.7} color={c.ink} />
      <OrbitText face="heavy" size={21} accessibilityRole="header" style={orb.grow}>Mes lignes</OrbitText>
      <OrbButton icon={editing ? Check : search ? X : Search}
        title={editing ? 'Terminer' : search ? 'Fermer la recherche' : 'Rechercher une ligne'}
        onPress={editing ? organize : () => { setSearch(!search); setQuery(''); }} />
    </View>
    {all ? <Field icon={Search} placeholder="Numéro, terminus ou commune" accessibilityLabel="Rechercher une ligne"
      value={query} onChangeText={setQuery} /> :
      <View style={[orb.row, orb.glass, glass, { padding: 4, gap: 0 }]}>
        {tabs.map(item => <Pressable key={item} accessibilityRole="tab" accessibilityState={{ selected: selected === item }}
          onPress={() => { setTab(item); setCategory(undefined); }}
          style={[styles.segment, item === selected && { backgroundColor: c.action }]}>
          <OrbitText face="heavy" size={15} adjustsFontSizeToFit numberOfLines={1}
            style={{ color: selected === item ? c.actionInk : c.ink }}>{item}</OrbitText>
        </Pressable>)}
      </View>}
    {!all && selected === 'Bus' && <View style={{ marginTop: 16 }}>
      <ChipRail>
        <Chip pressed={!category} onPress={() => setCategory(undefined)}>Toutes</Chip>
        {groups.filter(name => visible.some(line => line.category === name && mode(line) === 'Bus')).map(name =>
          <Chip key={name} pressed={category === name} onPress={() => setCategory(name)}>{name}</Chip>)}
      </ChipRail>
    </View>}
    {loadError ? <NetworkError /> : !network ? <Loading /> : !shown.length ? <View style={{ marginTop: 24 }}><Empty
      title={selected === 'Favoris' && !all ? 'Aucune ligne favorite' : 'Aucune ligne trouvée'}
      action={selected === 'Favoris' && !all ? 'Ajouter mes favoris' : 'Voir toutes les lignes'}
      onPress={selected === 'Favoris' && !all ? organize : () => { setQuery(''); setSearch(true); }} /></View> : null}
    <BounceIn identity={selected} reduced={reduced}>
      {orbit.length ? <LineOrbit key={selected} routes={orbit} /> : null}
      {(editing || (!search && (selected === 'Tram' || (selected === 'Favoris' && favorites.length > 0)))) &&
        <Pressable accessibilityRole="button" style={[orb.row, { justifyContent: 'center', minHeight: 55 }]} onPress={organize}>
          {editing ? <Check size={18} color={c.ink} /> : <Pencil size={17} color={c.ink} />}
          <OrbitText>{editing ? 'Terminer' : 'Organiser mes favoris'}</OrbitText>
        </Pressable>}
      {rest.length > 0 && <View style={styles.sections}>
        {(query.trim() ? ['Résultats'] : groups).map(name => {
          const items = query.trim() ? rest : rest.filter(line => line.category === name);
          return items.length ? <Section key={name} title={name}>
            <View style={styles.grid}>{items.map(line =>
              <LineTile key={line.id} line={line} favorite={prefs.lines.includes(line.id)}
                edit={editing ? () => toggle('lines', line.id) : undefined} />)}</View>
          </Section> : null;
        })}
      </View>}
    </BounceIn>
  </Screen>;
}

const styles = StyleSheet.create({
  orbit: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  satellite: { position: 'absolute', justifyContent: 'center', alignItems: 'center', borderRadius: 60, gap: 4, padding: 5,
    borderWidth: 1.5 },
  segment: { flex: 1, minHeight: 39, paddingVertical: 6, alignItems: 'center', justifyContent: 'center', borderRadius: 28 },
  sections: { gap: 20, marginTop: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  tile: { width: '48%', minWidth: 122 },
  tram: { width: '30.8%', minWidth: 75 },
  tramLink: { flexDirection: 'column', justifyContent: 'center', gap: 7 },
  tramTitle: { textAlign: 'center', fontSize: 15 },
  wide: { width: '100%' },
  link: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 13,
    borderRadius: 19, minHeight: 68, flexGrow: 1 },
  name: { flex: 1, minWidth: 0, fontSize: 15 },
  star: { position: 'absolute', top: 7, right: 8 },
});
