import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, Castle, ExternalLink, Footprints, Palette, Trees } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { journeyBounds } from '../data/journey-map';
import { walkingTrace } from '../data/journey';
import { outingPlaces, outings, type Outing } from '../data/outings';
import { useTransit } from '../data/state';
import { Button, Card, Chip, IconButton, PageTitle, Row, Screen, Section, Type } from '../ui/components';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { stroke, useColors } from '../ui/theme';
import { TransitMap } from '../ui/TransitMap';
import { useQuery } from './shared';

const icons = { Nature: Trees, Patrimoine: Castle, 'Street art': Palette };
const tones = { Nature: 'turquoise', Patrimoine: 'lime', 'Street art': 'coral' } as const;

export function Outings() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const [theme, setTheme] = useState<Outing['theme']>();
  const c = useColors();
  const reduced = useReducedMotion();
  const outing = outings.find((item) => item.id === id);
  if (outing) return <OutingDetails key={outing.id} outing={outing} />;
  return <Screen details>
    <PageTitle title="Balades à thème" back />
    <View style={styles.chips}>
      <Chip pressed={!theme} onPress={() => setTheme(undefined)}>Toutes</Chip>
      {(Object.keys(icons) as Outing['theme'][]).map((tag) => <Chip key={tag} pressed={theme === tag} onPress={() => setTheme(tag)}>{tag}</Chip>)}
    </View>
    {outings.filter((item) => !theme || item.theme === theme).map((item) => {
      const Icon = icons[item.theme];
      return <BounceIn key={item.id} identity={item.id} reduced={reduced}>
        <Card><Row leading={<View style={[styles.listIcon, { backgroundColor: c[tones[item.theme]] }]}><Icon size={23} color={c.popInk}
          strokeWidth={stroke.activeIcon} /></View>} title={item.name} subtitle={`${item.area} · ${item.stops.length} étapes`}
          onPress={() => router.push({ pathname: '/outings', params: { id: item.id } })} /></Card>
      </BounceIn>;
    })}
  </Screen>;
}

function OutingDetails({ outing }: { outing: Outing }) {
  const c = useColors();
  const d = useTransit();
  const reduced = useReducedMotion();
  const stops = useMemo(() => outingPlaces(outing), [outing]);
  const bounds = useMemo(() => journeyBounds(stops), [stops]);
  const { value: paths } = useQuery(() => d.network && d.walking ? Promise.all(stops.slice(1).map((place, index) =>
    walkingTrace(d.network!.reader, d.walking!, stops[index], place, false).catch(() => undefined)))
    : undefined, [d.network, d.walking, stops]);
  const segments = paths?.flatMap((path, index) => path?.length ? [{ id: String(index), path, color: c.primary }] : []);
  const Icon = icons[outing.theme];
  return <Screen details>
    <PageTitle title={outing.name} subtitle={outing.area} back />
    <View style={[styles.banner, { backgroundColor: c[tones[outing.theme]], borderColor: c.border }]}>
      <Icon size={28} color={c.popInk} strokeWidth={stroke.activeIcon} />
      <Type kind="heading" style={{ color: c.popInk }}>{`${outing.theme} · ${stops.length} étapes`}</Type>
    </View>
    <TransitMap center={stops[0]} bounds={bounds} height={250} reducedMotion={reduced} routes={segments}
      places={stops.map((place) => ({ ...place, label: place.name }))} />
    <Button title="Rejoindre le départ" primary icon={ArrowRight} onPress={() =>
      router.push({ pathname: '/journey', params: { discovery: stops[0].id } })} />
    <Section title="Les étapes">
      {stops.map((place, index) => <Card key={place.id}>
        <Row icon={Icon} title={place.name} subtitle={place.idea} trailing={<IconButton title={`Voir la fiche de ${place.name}`}
          icon={ExternalLink} onPress={() => void Linking.openURL(place.source).catch(() => {})} />} />
        {index > 0 ? <View style={styles.action}><Button title="Itinéraire depuis l’étape précédente" icon={Footprints}
          onPress={() => router.push({ pathname: '/journey', params: { discovery: place.id, fromDiscovery: stops[index - 1].id } })} /></View> : null}
      </Card>)}
    </Section>
  </Screen>;
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: stroke.border, borderRadius: 22, padding: 14 },
  action: { paddingHorizontal: 12, paddingBottom: 12 },
  listIcon: { padding: 9, borderRadius: 13 },
});
