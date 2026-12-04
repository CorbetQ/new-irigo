import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Bell, Download, Map as MapIcon, Route as RouteIcon, Trash2 } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { useFollow } from '../data/follow-state';
import { tripPlans } from '../data/personal-store';
import { useTransit } from '../data/state';
import { clock, displayDate } from '../data/time';
import type { TripPlan } from '../data/trip-plan';
import { deleteTripPlan, reminderLabel } from '../data/trip-reminders';
import { Button, Card, Empty, IconButton, Loading, PageTitle, Row, Screen, Type, Warning } from '../ui/components';
import { JourneyMap } from './JourneyMap';

export function PlannedTrips() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const d = useTransit();
  const follow = useFollow();
  const [trips, setTrips] = useState<TripPlan[]>();
  const [map, setMap] = useState<TripPlan>();
  const [error, setError] = useState('');
  const [starting, setStarting] = useState(false);

  useFocusEffect(useCallback(() => {
    let active = true;
    void tripPlans().then((items) => { if (active) setTrips(items); })
      .catch(() => { if (active) setError('Impossible d’ouvrir les trajets enregistrés.'); });
    return () => { active = false; };
  }, []));

  function remove(item: TripPlan) {
    Alert.alert('Supprimer ce trajet ?', 'La carte téléchargée et le rappel associés seront retirés.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void deleteTripPlan(item.id)
        .then(() => setTrips((current) => current?.filter(({ id }) => id !== item.id)))
        .catch(() => setError('La suppression du trajet a échoué.')) },
    ]);
  }

  const items = trips?.slice().sort((a, b) => Number(b.id === id) - Number(a.id === id));
  return <Screen details>
    <PageTitle title="Trajets enregistrés" back />
    {error ? <Warning text={error} /> : !items ? <Loading /> : !items.length ? <Empty
      title="Aucun trajet enregistré" text="Télécharge un trajet ou programme un rappel depuis les résultats d’itinéraire."
      action="Chercher un itinéraire" onPress={() => router.push('/journey')} /> : null}
    {items?.map((item) => {
      const reminder = reminderLabel(item, d.now);
      return <Card key={item.id}>
        <Row icon={item.map ? Download : reminder ? Bell : RouteIcon} title={`${item.origin.name} → ${item.destination.name}`}
          subtitle={`${displayDate(item.journey.departure)} · ${clock(item.journey.departure)}–${clock(item.journey.arrival)}`} />
        <View style={styles.actions}>
          <View style={styles.grow}>
            {reminder ? <Type kind="small">{reminder}</Type> : null}
            {item.tracks?.length ? <Button title={item.map ? 'Ouvrir la carte hors ligne' : 'Ouvrir le tracé'} icon={MapIcon}
              onPress={() => setMap(item)} /> : null}
            {item.journey.arrival > d.now ? <Button title="Suivre ce trajet" icon={RouteIcon} disabled={starting} onPress={() => {
              setStarting(true);
              void follow.start(item.journey, d.network, item.origin, item.destination).then(() => router.push('/suivi'))
                .catch(() => setError('Le suivi n’a pas pu démarrer.')).finally(() => setStarting(false));
            }} /> : null}
          </View>
          <IconButton title="Supprimer le trajet et son rappel" icon={Trash2} onPress={() => remove(item)} />
        </View>
      </Card>;
    })}
    {map ? <JourneyMap journey={map.journey} origin={map.origin} destination={map.destination}
      saved={map.tracks} offlineMap={map.map} onClose={() => setMap(undefined)} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  actions: { padding: 12, flexDirection: 'row', gap: 10, alignItems: 'flex-end' }, grow: { flex: 1, gap: 8 },
});
