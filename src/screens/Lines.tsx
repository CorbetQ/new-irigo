import { memo, useMemo, useState } from 'react';
import { Animated, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { PetitTram } from '../ui/PetitTram';
import { Search, Star } from 'lucide-react-native';
import { categories, schoolLines } from '../data/gtfs';
import { lineTitle, matchingLines, type Route } from '../data/network';
import { useTransit } from '../data/state';
import { Badge, Button, Chip, ChipRail, Empty, Field, Loading, NetworkError, PageTitle, Screen, Section, Type } from '../ui/components';
import { BounceIn, usePressBounce, useReducedMotion } from '../ui/motion';
import { routeTone, useColors } from '../ui/theme';
import { linePage } from './shared';

const LineTile = memo(function LineTile({ line, favorite }: { line: Route; favorite: boolean }) {
  const c = useColors();
  const bounce = usePressBounce();
  const title = lineTitle(line);
  return <Animated.View style={[styles.tile, line.mode === 0 && styles.tram, line.mode === 2 && styles.wide, bounce.style]}>
    <Pressable accessibilityRole="button" accessibilityLabel={favorite ? `${title}, favorite` : title}
      onPressIn={bounce.onPressIn} onPressOut={bounce.onPressOut} onPress={() => linePage(line.id)}
      style={[styles.link, line.mode === 0 && styles.tramLink, { backgroundColor: routeTone(line.color, c.dark).soft }]}>
      <Badge line={line} />
      <Type style={line.mode === 0 ? styles.tramTitle : styles.name}>{title}</Type>
      {favorite ? <Star style={styles.star} size={13} color={c.ink} fill={c.ink} /> : null}
    </Pressable>
  </Animated.View>;
});

function FavoriteOrbit({ routes }: { routes: Route[] }) {
  const { width } = useWindowDimensions();
  const colors = useColors();
  const size = Math.min(350, width - 38);
  const bubble = Math.min(88, Math.floor(size * .277));
  const radius = (size - bubble) / 2;
  return <View style={[styles.orbit, { width: size, height: size }]}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={radius} fill="#FFFFFF17" stroke="#FFFFFF88" strokeWidth={13} />
    </Svg>
    <PetitTram size={size * .34} tilt={7} />
    {routes.map((line, i) => {
      const angle = 2 * Math.PI * i / routes.length;
      return <Pressable key={line.id} accessibilityRole="button" accessibilityLabel={lineTitle(line)}
        onPress={() => linePage(line.id)}
        style={({ pressed }) => [styles.satellite, {
          left: radius * (1 + Math.sin(angle)), top: radius * (1 - Math.cos(angle)),
          backgroundColor: pressed ? colors.sunken : colors.surface + 'EB', width: bubble, height: bubble,
        }]}>
        <Badge line={line} compact={bubble < 79} />
        <Type kind="caption" numberOfLines={1} adjustsFontSizeToFit>{lineTitle(line)}</Type>
      </Pressable>;
    })}
  </View>;
}

const all = 'Toutes';
const favorites = 'Favoris';

export function Lines() {
  const { lines, prefs, network, loadError } = useTransit();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(prefs.lines.length ? favorites : all);
  const { width, fontScale } = useWindowDimensions();
  const reduced = useReducedMotion();
  const visible = useMemo(() => lines.filter((line) => prefs.showSchoolLines || line.category !== schoolLines),
    [lines, prefs.showSchoolLines]);
  const groups = categories.filter((name) => visible.some((line) => line.category === name));
  const filters = [all, favorites, ...groups];
  const selected = filters.includes(category) ? category : all;
  const shown = matchingLines(visible.filter((line) => selected === all ||
    (selected === favorites ? prefs.lines.includes(line.id) : selected === line.category)), query);
  const orbit = selected === favorites && !query.trim() && fontScale <= 1.2 && width >= 300
    ? shown.filter(line => line.mode !== 2 && line.name.length <= 4).slice(0, 6) : [];
  const rest = shown.filter(line => !orbit.includes(line));
  return <Screen>
    <PageTitle title={selected === favorites ? "Mes lignes" : "Lignes"} />
    <Field icon={Search} placeholder="Numéro, terminus ou commune" accessibilityLabel="Rechercher une ligne" value={query} onChangeText={setQuery} />
    <ChipRail>{filters.map((item) => <Chip key={item} pressed={selected === item} onPress={() => setCategory(item)}>{item}</Chip>)}</ChipRail>
    {loadError ? <NetworkError /> : !network ? <Loading /> : !shown.length ? <Empty
      title={selected === favorites && !query ? 'Aucune ligne favorite' : 'Aucune ligne trouvée'}
      text={selected === favorites && !query ? 'Ajoute une ligne avec l’étoile de sa fiche.' : undefined}
      action="Voir toutes les lignes" onPress={() => { setQuery(''); setCategory(all); }} /> : null}
    <BounceIn identity={selected} reduced={reduced} style={styles.sections}>
      {orbit.length ? <>
        <FavoriteOrbit routes={orbit} />
        <Button title="Parcourir toutes les lignes" icon={Search} onPress={() => setCategory(all)} />
      </> : null}
      {(query.trim() ? ['Résultats'] : groups).map((name) => {
        const items = query.trim() ? rest : rest.filter((line) => line.category === name);
        return items.length ? <Section key={name} title={name}>
          <View style={styles.grid}>{items.map((line) =>
            <LineTile key={line.id} line={line} favorite={prefs.lines.includes(line.id)} />)}</View>
        </Section> : null;
      })}
    </BounceIn>
  </Screen>;
}

const styles = StyleSheet.create({
  orbit: { alignSelf: 'center', alignItems: 'center', justifyContent: 'center' },
  satellite: { position: 'absolute', justifyContent: 'center', alignItems: 'center', borderRadius: 60, gap: 4, padding: 5,
    borderWidth: 1.5, borderColor: '#FFFFFFA8' },
  sections: { gap: 20 },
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
