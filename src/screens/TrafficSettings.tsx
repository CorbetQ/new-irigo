import { useFocusEffect } from 'expo-router';
import { Bell, Settings2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { allowNotifications, notificationsAllowed } from '../data/notifications';
import type { TrafficScope } from '../data/preferences';
import { useTransit } from '../data/state';
import { Button, Card, Chip, PageTitle, Row, Screen, Type, Warning } from '../ui/components';

const scopes: { value: TrafficScope; label: string; detail: string }[] = [
  { value: 'off', label: 'Désactivées', detail: 'Consulte les perturbations depuis l’onglet Infos.' },
  { value: 'favorites', label: 'Mes favoris', detail: 'Alertes de tes lignes et arrêts favoris, et alertes générales du réseau.' },
  { value: 'network', label: 'Tout le réseau', detail: 'Alertes pour toutes les lignes Irigo.' },
];

export function TrafficSettings() {
  const { prefs, setTraffic } = useTransit();
  const [allowed, setAllowed] = useState<boolean>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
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
    {error || (allowed === false && prefs.traffic !== 'off') ? <View style={styles.group}>
      <Warning text={error || 'Le téléphone bloque les notifications.'} />
      {Platform.OS !== 'web' ? <Button title="Réglages du téléphone" icon={Settings2} onPress={() => void Linking.openSettings()} /> : null}
    </View> : null}
    <Type kind="small" muted>Le téléphone décide quand vérifier les alertes en arrière-plan. Ouvre l’app pour les actualiser immédiatement.</Type>
  </Screen>;
}

const styles = StyleSheet.create({ group: { gap: 8 } });
