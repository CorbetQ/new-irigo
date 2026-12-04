import { router } from 'expo-router';
import { Bookmark, Dices, ExternalLink, Footprints, MapPin, Search, Trees } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { chooseDiscovery, discoveries } from '../data/discovery';
import { normalize } from '../data/gtfs';
import { useTransit } from '../data/state';
import { Button, Card, Empty, Field, IconButton, Loading, NetworkError, PageTitle, Row, Screen, Type } from '../ui/components';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { stroke, useColors } from '../ui/theme';
import { stopPage, useQuery } from './shared';

export function Discover() {
  const { network, loadError } = useTransit();
  const c = useColors();
  const reduced = useReducedMotion();
  const { value: pool, failed } = useQuery(() => network && discoveries(network.reader), [network]);
  const [commune, setCommune] = useState('');
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [selection, setSelection] = useState<ReturnType<typeof chooseDiscovery>>();
  const eligible = useMemo(() => pool?.filter(({ place }) => !commune || place.commune === commune) ?? [], [pool, commune]);
  const communes = useMemo(() => [...new Set(pool?.map(({ place }) => place.commune))].sort((a, b) => a.localeCompare(b, 'fr')), [pool]);
  useEffect(() => {
    setSelection((previous) => eligible.find(({ place }) => place.id === previous?.place.id) ?? chooseDiscovery(eligible));
  }, [eligible]);
  function chooseCommune(value: string) {
    setCommune(value);
    setPicking(false);
    setSearch('');
  }
  return <Screen details>
    <PageTitle title="J’ai de la chance" back />
    <Button title="Explorer les balades à thème" icon={Footprints} onPress={() => router.push('/outings')} />
    {communes.length ? <Card><Row icon={MapPin} title={commune || 'Toute l’agglo'}
      subtitle={picking ? 'Fermer le choix de commune' : 'Choisir une commune'} onPress={() => setPicking(!picking)} /></Card> : null}
    {picking ? <>
      <Field icon={Search} placeholder="Rechercher une commune" accessibilityLabel="Rechercher une commune" value={search} onChangeText={setSearch} />
      <Card><Row icon={Dices} title="Toute l’agglo" onPress={() => chooseCommune('')} />
        {communes.filter((name) => normalize(name).includes(normalize(search))).map((name) => <Row key={name}
          divider title={name} onPress={() => chooseCommune(name)} />)}</Card>
    </> :
    loadError ? <NetworkError /> : failed ? <Empty title="Impossible de trouver les arrêts à proximité" /> : !pool ? <Loading />
      : !selection ? eligible.length ? <Loading /> : <Empty title="Pas de découverte à proposer pour le moment" /> : <>
        <BounceIn identity={selection.place.id} reduced={reduced} style={[styles.hero, {
          backgroundColor: selection.place.category === 'Plein air' ? c.turquoise : c.coral, borderColor: c.border,
        }]}>
          <View style={styles.heroRow}>
            <Type kind="small" style={{ color: c.popInk }}>{`${selection.place.commune} · ${selection.place.category}`}</Type>
            {selection.place.category === 'Plein air' ? <Trees size={30} color={c.popInk} /> : <Dices size={30} color={c.popInk} />}
          </View>
          <Type kind="title" style={{ color: c.popInk }}>{selection.place.name}</Type>
          <Type style={{ color: c.popInk }}>{selection.place.idea}</Type>
        </BounceIn>
        <Card><Row icon={MapPin} title={selection.stop.name}
          subtitle={`Arrêt à environ ${Math.max(10, Math.round(selection.stop.distance / 10) * 10)} m à vol d’oiseau`}
          onPress={() => stopPage(selection.stop.id)} />
          <Row divider icon={ExternalLink} title="Voir le lieu et sa fiche" onPress={() => void Linking.openURL(selection.place.source).catch(() => {})} />
        </Card>
        <View style={styles.actions}>
          <View style={styles.grow}><Button title="Y aller" icon={Footprints} primary onPress={() => {
            router.push({ pathname: '/journey', params: { discovery: selection.place.id } });
          }} /></View>
          <IconButton title="Enregistrer ce lieu" icon={Bookmark}
            onPress={() => router.push({ pathname: '/place', params: { discovery: selection.place.id } })} />
        </View>
        {eligible.length > 1 ? <Button title={eligible.some((item) => item.stop.name !== selection.stop.name) ? 'Un autre arrêt' : 'Un autre lieu'}
          icon={Dices} onPress={() => setSelection(chooseDiscovery(eligible.filter(({ place }) => place.id !== selection.place.id), selection.stop.name))} /> : null}
      </>}
  </Screen>;
}

const styles = StyleSheet.create({
  hero: { borderWidth: stroke.border, borderRadius: 28, padding: 21, gap: 12 },
  heroRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  grow: { flex: 1 },
});
