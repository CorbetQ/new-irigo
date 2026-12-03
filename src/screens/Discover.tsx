import { router } from 'expo-router';
import { Bookmark, Dices, ExternalLink, Footprints, MapPin, Trees } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { chooseDiscovery, discoveries } from '../data/discovery';
import { useTransit } from '../data/state';
import { Button, Card, Empty, IconButton, Loading, NetworkError, PageTitle, Row, Screen, Type } from '../ui/components';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { stroke, useColors } from '../ui/theme';
import { stopPage, useQuery } from './shared';

export function Discover() {
  const { network, loadError } = useTransit();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value: pool, failed } = useQuery(() => network && discoveries(network.reader), [network]);
  const [selection, setSelection] = useState<ReturnType<typeof chooseDiscovery>>();
  useEffect(() => {
    if (pool?.length) setSelection((previous) => previous ?? chooseDiscovery(pool));
  }, [pool]);
  return <Screen details>
    <PageTitle title="J’ai de la chance" back />
    {loadError ? <NetworkError /> : failed ? <Empty title="Impossible de trouver les arrêts à proximité" /> : !pool ? <Loading />
      : !selection ? pool.length ? <Loading /> : <Empty title="Pas de découverte à proposer pour le moment" /> : <>
        <BounceIn identity={selection.place.id} reduced={reduced} style={[styles.hero, {
          backgroundColor: selection.place.category === 'Plein air' ? c.turquoise : c.coral, borderColor: c.border,
        }]}>
          <View style={styles.heroRow}>
            <Type kind="small" style={{ color: c.popInk }}>{selection.place.category}</Type>
            {selection.place.category === 'Plein air' ? <Trees size={30} color={c.popInk} /> : <Dices size={30} color={c.popInk} />}
          </View>
          <Type kind="title" style={{ color: c.popInk }}>{selection.place.name}</Type>
          <Type style={{ color: c.popInk }}>{selection.place.idea}</Type>
        </BounceIn>
        <Card><Row icon={MapPin} title={selection.stop.name}
          subtitle={`Arrêt à environ ${Math.max(10, Math.round(selection.stop.distance / 10) * 10)} m à vol d’oiseau`}
          onPress={() => stopPage(selection.stop.id)} />
          <Row divider icon={ExternalLink} title="Consulter les infos de visite" onPress={() => void Linking.openURL(selection.place.source).catch(() => {})} />
        </Card>
        <View style={styles.actions}>
          <View style={styles.grow}><Button title="Y aller" icon={Footprints} primary onPress={() => {
            router.push({ pathname: '/journey', params: { discovery: selection.place.id } });
          }} /></View>
          <IconButton title="Enregistrer ce lieu" icon={Bookmark}
            onPress={() => router.push({ pathname: '/place', params: { discovery: selection.place.id } })} />
        </View>
        <Button title="Un autre arrêt" icon={Dices} onPress={() => setSelection(chooseDiscovery(pool, selection.stop.name))} />
      </>}
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { borderWidth: stroke.border, borderRadius: 28, padding: 21, gap: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
});
