import { useFocusEffect } from 'expo-router';
import { Bell, Settings2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { allowNotifications, notificationsAllowed } from '../data/notifications';
import { validTrafficRule, type TrafficRule, type TrafficScope } from '../data/preferences';
import { lineItineraries } from '../data/itineraries';
import { lineTitle } from '../data/network';
import { useTransit } from '../data/state';
import { Badge, Button, Card, Chip, Field, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { LinePicker } from './LinePicker';
import { useQuery } from './shared';

const scopes: { value: TrafficScope; label: string; detail: string }[] = [
  { value: 'off', label: 'Désactivées', detail: 'Consulte les perturbations depuis l’onglet Infos.' },
  { value: 'favorites', label: 'Mes favoris', detail: 'Alertes de tes lignes et arrêts favoris, et alertes générales du réseau.' },
  { value: 'network', label: 'Tout le réseau', detail: 'Alertes pour toutes les lignes Irigo.' },
  { value: 'custom', label: 'Alertes personnalisées', detail: 'Choisis tes lignes, tes directions et tes créneaux.' },
];

export function TrafficSettings() {
  const { prefs, setTraffic, setTrafficRules, lineById, network } = useTransit();
  const [allowed, setAllowed] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [rule, setRule] = useState<TrafficRule>();
  const [editing, setEditing] = useState<number>();
  const rules = prefs.trafficRules ?? [];
  const { value: itineraries } = useQuery(() => network && rule?.route
    ? lineItineraries(network.reader, rule.route) : undefined, [network, rule?.route]);
  const { value: names } = useQuery(() => network && prefs.trafficRules?.length ? Promise.all(
    [...new Set(prefs.trafficRules.map(({ route }) => route))].map(async (route) =>
      (await lineItineraries(network.reader, route)).map(({ id, label }) => [`${route}/${id}`, label] as const))
  ).then((items) => new Map(items.flat())) : undefined, [network, prefs.trafficRules]);
  useFocusEffect(useCallback(() => {
    if (Platform.OS === 'web') return;
    function check() { void notificationsAllowed('traffic').then(setAllowed).catch(() => {}); }
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => sub.remove();
  }, []));

  async function choose(scope: TrafficScope) {
    if (busy) return;
    setError('');
    if (scope === 'off') { setTraffic(scope); return; }
    setBusy(true);
    try {
      const granted = await allowNotifications('traffic');
      setAllowed(granted);
      if (granted) setTraffic(scope);
      else setError('Autorise les notifications dans les réglages du téléphone, puis choisis les alertes qui t’intéressent.');
    } catch { setError('Les notifications sont indisponibles pour le moment.'); }
    finally { setBusy(false); }
  }

  return <Screen details>
    <PageTitle title="Notifications trafic" back />
    <Card>{scopes.map(({ value, label, detail }, index) => <Row key={value} divider={index > 0}
      icon={Bell} title={label} subtitle={detail} onPress={() => void choose(value)}
      trailing={prefs.traffic === value ? <Chip pressed>Sélection</Chip> : undefined} />)}</Card>
    {prefs.traffic === 'favorites' && !prefs.lines.length && !prefs.stops.length
      ? <Warning text="Tu n’as pas encore de favoris. Les alertes générales restent activées." /> : null}
    {prefs.traffic === 'custom' ? <Section title="Mes créneaux">
      {rules.map((item, index) => {
        const line = lineById.get(item.route);
        const direction = item.direction ? names?.get(`${item.route}/${item.direction}`) ?? 'Direction sélectionnée' : 'Toutes directions';
        const when = item.from === item.to ? 'Toute la journée' : `${item.from}–${item.to}`;
        return <Card key={index}><Row leading={<Badge line={line} fallback={item.route} />}
          title={lineTitle(line, item.route)} subtitle={`${direction}\n${item.days.map((day) => days[day - 1]).join(' · ')} · ${when}`}
          onPress={() => { setRule(item); setEditing(index); }}
          trailing={<Chip onPress={() => {
            setTrafficRules(rules.filter((_, n) => n !== index)); setRule(undefined); setEditing(undefined);
          }}>Retirer</Chip>} /></Card>;
      })}
      {!rule && rules.length < 20 ? <Button title="Ajouter un créneau" onPress={() => {
        setEditing(undefined); setRule({ route: '', days: [1, 2, 3, 4, 5], from: '06:00', to: '10:00' });
      }} /> : null}
      {rule ? <>
        {rule.route ? <Card><Row leading={<Badge line={lineById.get(rule.route)} fallback={rule.route} />}
          title={lineTitle(lineById.get(rule.route), rule.route)}
          onPress={() => setRule({ ...rule, route: '', direction: undefined })} /></Card> :
          <LinePicker onPick={(route) => setRule({ ...rule, route, direction: undefined })} />}
        {rule.route ? <>
          <View style={styles.chips}>
            <Chip pressed={!rule.direction} onPress={() => setRule({ ...rule, direction: undefined })}>Toutes directions</Chip>
            {itineraries?.map(({ id, label }) => <Chip key={id} pressed={rule.direction === id}
              onPress={() => setRule({ ...rule, direction: id })}>{label}</Chip>)}
          </View>
          <View style={styles.chips}>{days.map((day, index) => <Chip key={day} pressed={rule.days.includes(index + 1)}
            onPress={() => setRule({ ...rule, days: rule.days.includes(index + 1)
              ? rule.days.filter((value) => value !== index + 1) : [...rule.days, index + 1].sort() })}>{day}</Chip>)}</View>
          <View style={styles.chips}>
            <View style={styles.time}><Type kind="small">De</Type>
              <Field value={rule.from} maxLength={5} accessibilityLabel="Heure de début" placeholder="06:00" onChangeText={(from) => setRule({ ...rule, from })} /></View>
            <View style={styles.time}><Type kind="small">À</Type>
              <Field value={rule.to} maxLength={5} accessibilityLabel="Heure de fin" placeholder="10:00" onChangeText={(to) => setRule({ ...rule, to })} /></View>
          </View>
          <Type kind="caption" muted>Indique les heures au format 24 h. Deux heures identiques couvrent toute la journée.</Type>
          <Button title="Enregistrer le créneau" primary disabled={!validTrafficRule(rule)} onPress={() => {
            setTrafficRules(editing === undefined ? [...rules, rule] : rules.map((item, index) => index === editing ? rule : item));
            setRule(undefined); setEditing(undefined);
          }} />
        </> : null}
        <Button title="Annuler" onPress={() => { setRule(undefined); setEditing(undefined); }} />
      </> : null}
      {rules.length ? <Type kind="caption" muted>Une alerte générale ou valable pour toute la ligne s’applique aussi à la direction choisie.</Type> : null}
    </Section> : null}
    {error || (allowed === false && prefs.traffic !== 'off') ? <View style={styles.group}>
      <Warning text={error || 'Le téléphone bloque les notifications.'} />
      {Platform.OS !== 'web' ? <Button title="Réglages du téléphone" icon={Settings2} onPress={() => void Linking.openSettings()} /> : null}
    </View> : null}
    <Type kind="small" muted>Le téléphone décide quand vérifier les alertes en arrière-plan. Ouvre l’app pour les actualiser immédiatement.</Type>
  </Screen>;
}

const days = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
const styles = StyleSheet.create({
  group: { gap: 8 }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: { flex: 1, minWidth: 105, gap: 4 },
});
