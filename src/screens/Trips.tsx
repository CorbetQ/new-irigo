import { useFocusEffect, router } from 'expo-router';
import { ArrowRight, Footprints, Sparkles, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import type { CompletedTrip } from '../data/personal';
import { completedTrips, deleteHistory } from '../data/personal-store';
import { useTransit } from '../data/state';
import { clock, displayDate } from '../data/time';
import { Badge, Button, Card, Empty, IconButton, Loading, PageTitle, Screen, Section, Type, Warning } from '../ui/components';

export function useTripHistory() {
  const [history, setHistory] = useState<CompletedTrip[]>();
  const [error, setError] = useState(false);
  useFocusEffect(useCallback(() => {
    let mounted = true;
    void completedTrips().then((items) => {
      if (mounted) { setHistory(items); setError(false); }
    }).catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; };
  }, []));
  return { history, setHistory, error, setError };
}

const duration = (trip: CompletedTrip) => Math.round((trip.finishedAt - trip.startedAt) / 60);

export function Trips() {
  const { history, setHistory, error, setError } = useTripHistory();
  const { lineById } = useTransit();
  const [limit, setLimit] = useState(20);

  function erase() {
    Alert.alert('Effacer l’historique ?', 'Les trajets terminés et les statistiques associées seront supprimés de cet appareil.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Effacer', style: 'destructive', onPress: () => void deleteHistory()
        .then(() => setHistory([])).catch(() => setError(true)) },
    ]);
  }

  return <Screen details>
    <PageTitle title="Mes trajets" back action={history?.length ? <IconButton title="Effacer l’historique" icon={Trash2} onPress={erase} /> : undefined} />
    <Button title="Voir mon récap annuel" icon={Sparkles} primary trailing onPress={() => router.push('/recap')} />
    {error ? <Warning text="L’historique est indisponible pour le moment." /> : null}
    {!history && !error ? <Loading /> : null}
    {history && !history.length ? <Empty title="Aucun trajet terminé"
      text="L’historique se remplit à l’arrivée quand tu utilises le suivi d’itinéraire." action="Chercher un itinéraire" onPress={() => router.push('/journey')} /> : null}
    {history?.length ? <Section title="Trajets terminés">
      {history.slice(0, limit).map((trip) => <Card key={trip.id}>
        <View style={styles.trip}>
          <Type kind="small" muted>{`${displayDate(trip.finishedAt)} · arrivée à ${clock(trip.finishedAt)} · ${duration(trip)} min de suivi`}</Type>
          <Type kind="heading">{`${trip.from.name} → ${trip.to.name}`}</Type>
          <View style={styles.badges}>
            {trip.rides.map(({ route }, index) => <Badge key={`${route.id}/${index}`} line={lineById.get(route.id)} fallback={route.name} compact />)}
            {trip.walks ? <><Footprints size={18} /><Type kind="small" muted>{`≈ ${Math.round(trip.walkMeters / 10) * 10} m à pied prévus`}</Type></> : null}
          </View>
          {trip.from.place || trip.to.place ? <Button title="Refaire ce trajet" icon={ArrowRight} trailing
            onPress={() => router.push({ pathname: '/journey', params: { repeat: trip.id } })} /> : null}
        </View>
      </Card>)}
      {limit < history.length ? <Button title="Voir d’autres trajets" onPress={() => setLimit((value) => value + 20)} /> : null}
    </Section> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  trip: { padding: 14, gap: 9 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
});
