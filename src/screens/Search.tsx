import { useState } from 'react';
import { MapPin, Search as SearchIcon } from 'lucide-react-native';
import { normalize, schoolLines } from '../data/gtfs';
import { groupStops, searchStops } from '../data/network';
import { useTransit } from '../data/state';
import { Badge, Card, Empty, Field, PageTitle, Row, Screen, Section } from '../ui/components';
import { linePage, stopPage, useQuery } from './shared';

export function Search() {
  const [query, setQuery] = useState('');
  const { network, lines, prefs } = useTransit();
  const match = normalize(query);
  const { value: stops } = useQuery(() => network && searchStops(network.reader, query), [network, query]);
  const results = match ? lines.filter((line) => (prefs.showSchoolLines || line.category !== schoolLines) &&
    normalize(`${line.name} ${line.label}`).includes(match)).slice(0, 10) : [];
  return <Screen details>
    <PageTitle title="Rechercher" back />
    <Field icon={SearchIcon} value={query} onChangeText={setQuery} placeholder="Nom d’arrêt ou numéro de ligne" accessibilityLabel="Nom d’arrêt ou numéro de ligne" autoFocus />
    {!match ? <Empty title="Trouvez vos arrêts et lignes" text="Par exemple Ralliement, Belle-Beille ou tram A." /> : null}
    {match && stops?.length ? <Section title="Arrêts"><Card>{groupStops(stops, 10).map((stop, i) => <Row
      key={stop.id} divider={i > 0} icon={MapPin} title={stop.name} onPress={() => stopPage(stop.id)} />)}</Card></Section> : null}
    {results.length ? <Section title="Lignes"><Card>{results.map((line, i) => <Row key={line.id} divider={i > 0}
      leading={<Badge line={line} />} title={line.label} subtitle={line.category} onPress={() => linePage(line.id)} />)}</Card></Section> : null}
    {match && stops && !stops.length && !results.length ? <Empty title="Aucun résultat" text="Vérifiez l’orthographe ou essayez un autre nom." /> : null}
  </Screen>;
}
