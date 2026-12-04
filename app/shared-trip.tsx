import { router, useLocalSearchParams } from 'expo-router';
import { Route as RouteIcon } from 'lucide-react-native';
import { parseSharedTrip } from '../src/data/trip-share';
import { clock, displayDate } from '../src/data/time';
import { Button, Card, Empty, PageTitle, Row, Screen, Type } from '../src/ui/components';

export default function SharedTrip() {
  const { data } = useLocalSearchParams<{ data?: string }>();
  const trip = parseSharedTrip(data);
  return <Screen details>
    <PageTitle title="Trajet partagé" back />
    {trip ? <>
      <Type kind="heading">{`${trip.from.name} → ${trip.to.name}`}</Type>
      <Type kind="small">{`${displayDate(trip.start)} · ${clock(trip.start)}–${clock(trip.end)}`}</Type>
      <Card>{trip.legs.map((leg, index) => <Row key={index} divider={index > 0}
        title={`${leg.from} → ${leg.to}`} subtitle={`${leg.mode} · ${clock(leg.start)}–${clock(leg.end)}`} />)}</Card>
      <Button title="Recalculer ce trajet" icon={RouteIcon} primary onPress={() =>
        router.push({ pathname: '/journey', params: { shared: data! } })} />
    </> : <Empty title="Ce lien est incomplet ou invalide" action="Chercher un trajet" onPress={() => router.replace('/journey')} />}
  </Screen>;
}
