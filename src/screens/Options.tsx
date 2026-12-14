import { useState } from 'react';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import { Bell, Bookmark, Database, Download, ExternalLink, GraduationCap, History, MapPin, Moon, RadioTower, PanelsTopLeft, Sparkles, TramFront } from 'lucide-react-native';
import { Linking, StyleSheet, Switch, View } from 'react-native';
import { getStop, lineTitle } from '../data/network';
import { useTransit } from '../data/state';
import { Badge, Button, Card, Chip, Empty, PageTitle, Row, Screen, Section, Type } from '../ui/components';
import { useColors } from '../ui/theme';
import { useQuery } from './shared';

const dateLabel = (date: string) => `${date.slice(6, 8)}/${date.slice(4, 6)}/${date.slice(0, 4)}`;
const open = (url: string) => void Linking.openURL(url).catch(() => {});

export function Options() {
  const d = useTransit();
  const c = useColors();
  const [credits, setCredits] = useState(false);
  const version = Constants.expoConfig?.version;
  const snapshot = d.network?.info;
  const favorites = d.lines.filter((line) => d.prefs.lines.includes(line.id));
  const { value: stops } = useQuery(() => d.network && Promise.all(d.prefs.stops.map((id) => getStop(d.network!.reader, id))),
    [d.prefs.stops, d.network]);
  return <Screen tabs>
    <PageTitle title="Options" />
    <Section title="Mes trajets"><Card>
      <Row icon={Bookmark} title="Mes lieux" onPress={() => router.push('/places')} />
      <Row divider icon={History} title="Historique des trajets" onPress={() => router.push('/trips')} />
      <Row divider icon={Download} title="Trajets enregistrés" subtitle="Cartes hors ligne et rappels de départ"
        onPress={() => router.push('/planned-trips')} />
      <Row divider icon={Sparkles} title="Mon récap annuel" onPress={() => router.push('/recap')} />
    </Card></Section>
    <Section title="En direct"><Card>
      <Row icon={RadioTower} title="Tableau Live" subtitle="Programme les départs de tes lignes" onPress={() => router.push('/live-boards')} />
      <Row divider icon={Bell} title="Notifications trafic" subtitle={d.prefs.traffic === 'off' ? 'Désactivées'
        : d.prefs.traffic === 'favorites' ? 'Mes favoris' : d.prefs.traffic === 'custom' ? 'Créneaux personnalisés' : 'Tout le réseau'}
        onPress={() => router.push('/traffic-settings')} />
      <Row divider icon={Bell} title="Rappel de descente" onPress={() => router.push('/live-settings')} />
      <Row divider icon={PanelsTopLeft} title="Widget de départs" onPress={() => router.push('/widget-settings')} />
    </Card></Section>
    <Section title="Apparence"><Card>
      <Row icon={Moon} title="Thème de l’application" />
      <View style={styles.chips}>
        {([['system', 'Système'], ['light', 'Clair'], ['dark', 'Sombre']] as const).map(([id, label]) =>
          <Chip key={id} pressed={d.prefs.theme === id} onPress={() => d.setTheme(id)}>{label}</Chip>
        )}
      </View>
      <Row divider icon={GraduationCap} title="Afficher les lignes scolaires" subtitle="Dans le catalogue et la recherche"
        trailing={<Switch accessibilityLabel="Afficher les lignes scolaires" value={d.prefs.showSchoolLines}
          trackColor={{ false: c.sunken, true: c.primary }} onValueChange={d.setShowSchoolLines} />} />
    </Card></Section>
    <Section title="Mes favoris">
      {favorites.length || stops?.some(Boolean) ? <Card>
        {favorites.map((line, i) => <Row key={line.id} divider={i > 0} leading={<Badge line={line} />} title={lineTitle(line)}
          trailing={<Chip onPress={() => d.toggle('lines', line.id)}>Retirer</Chip>} />)}
        {stops?.flatMap((stop, i) => stop ? [<Row key={stop.id} divider={i > 0 || favorites.length > 0} icon={MapPin} title={stop.name}
          trailing={<Chip onPress={() => d.toggle('stops', stop.id)}>Retirer</Chip>} />] : [])}
      </Card> : <Empty title="Aucun favori enregistré" text="Les favoris restent sur cet appareil." />}
    </Section>
    <Section title="Données et services">
      <Card>
        <Row icon={Download} title="Mise à jour de l’app" onPress={() => router.push('/app-updates')} />
        <Row divider icon={Database} title="Horaires enregistrés" subtitle={snapshot ? `Valables du ${dateLabel(snapshot.start)} au ${dateLabel(snapshot.end)}` : 'En attente des données'} />
        <View style={styles.row}><Button title="Actualiser les horaires" onPress={() => { void d.checkStatic(true); void d.refresh(); }} /></View>
        <Row divider icon={TramFront} title="Tickets et abonnements Irigo" onPress={() => open('https://www.irigo.fr/titres-et-tarifs')} />
        <Row divider icon={Database} title="Sources et licences" onPress={() => setCredits(!credits)} />
        {credits ? <>
        <Row divider icon={ExternalLink} title="Données Irigo — Angers Loire Métropole" subtitle="Horaires et temps réel · ODbL 1.0"
          onPress={() => open('https://transport.data.gouv.fr/datasets/angers-loire-metropole-reseau-irigo-gtfs-gtfs-rt-siri')} />
        <Row divider icon={ExternalLink} title="Horaires TER — SNCF" subtitle="Horaires théoriques · ODbL 1.0"
          onPress={() => open('https://transport.data.gouv.fr/datasets/horaires-sncf')} />
        <Row divider icon={MapPin} title="OpenStreetMap et OpenFreeMap" subtitle="Carte et réseau piéton"
          onPress={() => open('https://www.openstreetmap.org/copyright')} />
        </> : null}
      </Card>
    </Section>
    <Type kind="small" muted>{`Maine en route${version ? ` ${version}` : ''} · Application indépendante`}</Type>
  </Screen>;
}

const styles = StyleSheet.create({ chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, padding: 12 }, row: { padding: 12, paddingTop: 0 } });
