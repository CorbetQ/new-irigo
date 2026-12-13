import { useState } from 'react';
import { router } from 'expo-router';
import { Bookmark, MapPin, Search as SearchIcon, Trees } from 'lucide-react-native';
import { schoolLines } from '../data/gtfs';
import { discoveryPlaces } from '../data/discovery';
import { groupStops, lineTitle, matchingLines, searchStops, searchTerm } from '../data/network';
import { usePlaces } from '../data/places-state';
import { useTransit } from '../data/state';
import { Badge, Card, Empty, Field, Loading, NetworkError, PageTitle, Row, Screen, Section, Warning } from '../ui/components';
import { linePage, stopPage, useQuery } from './shared';

export function Search() {
  const [query, setQuery] = useState('');
  const { network, lines, prefs, loadError } = useTransit();
  const { places } = usePlaces();
  const match = searchTerm(query);
  const { value, failed } = useQuery(() => network && match
    ? searchStops(network.reader, match).then((stops) => ({ match, stops })) : undefined, [network, match]);
  const stops = value?.match === match ? value.stops : undefined;
  const results = matchingLines(lines.filter((line) => (prefs.showSchoolLines || line.category !== schoolLines)
    && (match || prefs.lines.includes(line.id))), query).slice(0, 10);
  const linesFirst = results.some((line) => match === searchTerm(line.name) || match === searchTerm(lineTitle(line)));
  const saved = places?.filter((item) => searchTerm(`${item.label} ${item.name}`).includes(match)).slice(0, 5);
  const sights = match.length >= 3 ? discoveryPlaces.filter((item) =>
    searchTerm(`${item.name} ${item.commune}`).includes(match)).slice(0, 5) : [];
  const lineSection = results.length ? <Section title={match ? 'Lignes' : 'Lignes favorites'}><Card>
    {results.map((line, i) => <Row key={line.id} divider={i > 0} leading={<Badge line={line} />}
      title={lineTitle(line)} subtitle={line.category} onPress={() => linePage(line.id)} />)}
  </Card></Section> : null;
  return <Screen details>
    <PageTitle title="Rechercher" back />
    <Field icon={SearchIcon} value={query} onChangeText={setQuery} placeholder="Ligne, arrêt ou lieu" accessibilityLabel="Nom d’arrêt ou numéro de ligne" autoFocus />
    {loadError ? <NetworkError /> : failed ? <Warning text="La recherche d’arrêts est indisponible." /> : null}
    {linesFirst ? lineSection : null}
    {saved?.length ? <Section title="Mes lieux"><Card>{saved.map((place, i) =>
      <Row key={place.id} divider={i > 0} icon={Bookmark} title={place.label} subtitle={place.name}
        onPress={() => router.push({ pathname: '/journey', params: { place: place.id } })} />)}</Card></Section> : null}
    {match && !stops && !failed && !loadError ? <Loading label="Recherche des arrêts" /> : null}
    {match && stops?.length ? <Section title="Arrêts"><Card>{groupStops(stops, 8).map((stop, i) => <Row
      key={stop.id} divider={i > 0} icon={MapPin} title={stop.name} onPress={() => stopPage(stop.id)} />)}</Card></Section> : null}
    {sights.length ? <Section title="À découvrir"><Card>{sights.map((item, i) => <Row key={item.id} icon={Trees}
      divider={i > 0} title={item.name} subtitle={item.commune}
      onPress={() => router.push({ pathname: '/journey', params: { discovery: item.id } })} />)}</Card></Section> : null}
    {!linesFirst ? lineSection : null}
    {!saved?.length && !results.length && !sights.length && !loadError && !failed && (!match || stops?.length === 0)
      ? <Empty title={match ? 'Aucun résultat' : 'Où veux-tu aller ?'}
          text="Essaie Ralliement, Ligne A ou Château d’Angers." action={match ? 'Effacer la recherche' : 'Chercher un itinéraire'}
          onPress={() => match ? setQuery('') : router.push('/journey')} /> : null}
  </Screen>;
}
