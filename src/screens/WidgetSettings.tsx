import { Clock, MapPin, Search } from 'lucide-react-native';
import { useState } from 'react';
import { groupStops, searchStops, getStop } from '../data/network';
import { useTransit } from '../data/state';
import { Button, Card, Field, PageTitle, Row, Screen, Type } from '../ui/components';
import { useQuery } from './shared';

export function WidgetSettings() {
  const { prefs, setWidgetStop, network } = useTransit();
  const [query, setQuery] = useState('');
  const { value: data } = useQuery(() => network && searchStops(network.reader, query, 16)
    .then((hits) => ({ query, hits: groupStops(hits, 8) })), [network, query]);
  const { value: stop } = useQuery(() => network && prefs.widgetStop ? getStop(network.reader, prefs.widgetStop) : undefined,
    [network, prefs.widgetStop]);
  return <Screen details>
    <PageTitle title="Widget de départs" back />
    <Card><Row icon={Clock} title={prefs.widgetStop && stop ? stop.name : 'Choisir un arrêt'} subtitle="Prochains départs sur l’écran d’accueil" /></Card>
    <Field icon={Search} placeholder="Rechercher un arrêt" accessibilityLabel="Arrêt du widget" value={query} onChangeText={setQuery} />
    {data?.query === query && data.hits.length ? <Card>{data.hits.map((hit, index) => <Row key={hit.id}
      icon={MapPin} divider={index > 0} title={hit.name} onPress={() => { setWidgetStop(hit.id); setQuery(''); }} />)}</Card> : null}
    {prefs.widgetStop ? <Button title="Retirer l’arrêt du widget" onPress={() => setWidgetStop(undefined)} /> : null}
    <Type kind="small" muted>Depuis l’écran d’accueil du téléphone, ajoute le widget « Prochains départs » de Maine en route.</Type>
  </Screen>;
}
