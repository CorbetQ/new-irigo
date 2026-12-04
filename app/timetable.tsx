import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { ArrowLeft, ArrowRight } from 'lucide-react-native';
import { departures, getStop, hasDate, isRail, platforms } from '../src/data/network';
import { destinationKey } from '../src/data/destination';
import { lineItineraries } from '../src/data/itineraries';
import { useTransit } from '../src/data/state';
import { compactDate, displayDate, localDeparture, parisDate } from '../src/data/time';
import { Button, Departures, Empty, IconButton, Loading, NetworkError, PageTitle, Screen, Section, Type } from '../src/ui/components';
import { useQuery } from '../src/screens/shared';

export default function Timetable() {
  const { stop: id, route, all, direction, destination, itinerary } = useLocalSearchParams<{
    stop: string; route?: string; all?: string; direction?: string; destination?: string; itinerary?: string;
  }>();
  const d = useTransit();
  const [offset, setOffset] = useState(0);
  const [visible, setVisible] = useState(35);
  const day = parisDate(d.now).add({ days: offset });
  const start = localDeparture(day.toString(), '00:00');
  const end = localDeparture(day.add({ days: 1 }).toString(), '00:00') - 1;
  const { value: stop } = useQuery(() => d.network && getStop(d.network.reader, id), [d.network, id]);
  const { value: branch, failed: branchFailed } = useQuery(() => d.network && route && itinerary ? lineItineraries(d.network.reader, route)
    .then((routes) => routes.find((option) => option.id === itinerary) ?? null) : undefined, [d.network, route, itinerary]);
  const { value: result } = useQuery(() => {
    const db = d.network;
    if (!db || !stop || (itinerary && !branch)) return;
    return (async () => {
      const stops = all === '1' ? await platforms(db.reader, stop) : [stop];
      const desired = destination ? destinationKey(destination) : undefined;
      const list = await departures(db.reader, db.info, stops.map((item) => item.id), start, undefined, route, (end - start) / 3600, 10_000, start, direction,
        (item) => (!branch || branch.tripIds.has(item.trip)) && (!desired || destinationKey(item.headsign) === desired));
      return { start, list };
    })();
  }, [d.network, stop, all, route, start, end, direction, destination, itinerary, branch]);

  function change(delta: number) {
    setVisible(35);
    setOffset(offset + delta);
  }
  const info = isRail(id) ? d.network?.reader.rail?.info : d.network?.info;
  const valid = info && hasDate(info, compactDate(day));
  const next = result?.start === start ? result.list : undefined;
  return <Screen details>
    <PageTitle title="Fiche horaire" subtitle={[stop?.name, branch?.label ?? destination ?? direction].filter(Boolean).join(' · ') || undefined} back />
    <View style={styles.day}>
      <IconButton title="Jour précédent" icon={ArrowLeft} onPress={() => change(-1)} />
      <Type style={styles.date} accessibilityRole="header">{displayDate(start)}</Type>
      <IconButton title="Jour suivant" icon={ArrowRight} onPress={() => change(1)} />
    </View>
    {d.loadError ? <NetworkError /> : !d.network || stop === undefined ? <Loading /> : !stop ? <Empty title="Arrêt indisponible" />
      : branchFailed || branch === null ? <Empty title="Cette direction est indisponible" />
      : !valid ? <Empty title="Aucun horaire disponible pour cette date" action="Revenir à aujourd’hui" onPress={() => change(-offset)} />
      : !next ? <Loading label="Chargement des horaires de la journée" />
      : !next.length ? <Empty title="Aucun départ prévu ce jour" />
      : <Section title={route ? `Départs de la ligne ${d.lineById.get(route)?.name ?? route}` : 'Départs de la journée'}>
        <Departures list={next.slice(0, visible)} now={start} routes={d.lineById} absolute />
        {next.length > visible ? <Button title="Afficher les départs suivants" onPress={() => setVisible(visible + 35)} /> : null}
      </Section>}
  </Screen>;
}

const styles = StyleSheet.create({
  day: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  date: { flex: 1, textAlign: 'center' },
});
