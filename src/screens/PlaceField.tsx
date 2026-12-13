import { useEffect, useState } from 'react';
import { Keyboard, View } from 'react-native';
import { Bookmark, LocateFixed, MapPin, Search } from 'lucide-react-native';
import { discoveryPlaces } from '../data/discovery';
import { searchAddresses, type Place } from '../data/journey';
import { groupStops, searchStops, searchTerm } from '../data/network';
import { usePlaces } from '../data/places-state';
import { useTransit } from '../data/state';
import { Card, Chip, Field, Row, Type } from '../ui/components';
import { useQuery } from './shared';

export function PlaceField({ title, value, onChange, active = false, personal = false, editing, onEditing }: {
  title: string; value?: Place; onChange: (place?: Place) => void; active?: boolean; personal?: boolean;
  editing?: boolean; onEditing?: (open: boolean) => void;
}) {
  const d = useTransit();
  const { places } = usePlaces();
  const [query, setQuery] = useState('');
  const [local, setLocal] = useState(false);
  const open = editing ?? local;
  const setOpen = onEditing ?? setLocal;
  const [lookup, setLookup] = useState<{ query: string; places: Place[]; failed?: boolean }>();
  const { value: found } = useQuery(() => d.network && open && query.trim().length >= 2
    ? searchStops(d.network.reader, query, 14).then((stops) => ({ query, stops })) : undefined, [d.network, query, open]);
  const match = searchTerm(query);
  const sights = personal && open && match.length >= 3
    ? discoveryPlaces.filter((place) => searchTerm(place.name).includes(match)).slice(0, 3) : [];
  const saved = personal && open ? (places ?? []).filter((place) => !match || searchTerm(`${place.label} ${place.name}`).includes(match)).slice(0, 4) : [];
  const hits = open && found?.query === query ? groupStops(found.stops, 5) : [];
  const addresses = lookup?.query === query ? lookup.places : [];

  useEffect(() => {
    if (!open || value || query.trim().length < 3) return;
    const controller = new AbortController();
    const debounce = setTimeout(() => {
      void searchAddresses(query.trim(), controller.signal).then((result) => {
        if (!controller.signal.aborted) setLookup({ query, places: result });
      }).catch(() => {
        if (!controller.signal.aborted) setLookup({ query, places: [], failed: true });
      });
    }, 420);
    return () => { clearTimeout(debounce); controller.abort(); };
  }, [open, query, value]);

  function select(place: Place) {
    onChange(place);
    setQuery('');
    setOpen(false);
    Keyboard.dismiss();
  }

  return <View style={{ gap: 7 }}>
    <Type kind="small" accessibilityRole="header">{title}</Type>
    <Field icon={active ? LocateFixed : MapPin} accessibilityLabel={`${title}, arrêt ou adresse`} placeholder="Arrêt ou adresse"
      value={value && !open ? value.name : query} onFocus={() => { setOpen(true); setQuery(value?.name ?? query); }}
      selectTextOnFocus onChangeText={(text) => { setQuery(text); if (value) onChange(undefined); }}
      onSubmitEditing={() => {
        if (saved[0]) select({ ...saved[0], name: saved[0].label });
        else if (hits[0]) select({ ...hits[0], stop: hits[0].id });
        else if (sights[0]) select({ name: sights[0].name, lat: sights[0].lat, lon: sights[0].lon });
        else if (addresses[0]) select(addresses[0]);
      }} />
    {active && open ? <Chip tone="live" onPress={() => {
      void d.locate((point) => select({ ...point, name: 'Ma position' }));
    }}>{d.positionState === 'busy' ? 'Recherche de votre position' : 'Utiliser ma position'}</Chip> : null}
    {open && (saved.length || hits.length || addresses.length || sights.length) ? <Card>
      {saved.map((place, i) => <Row key={place.id} divider={i > 0} title={place.label} subtitle={place.name}
        icon={Bookmark} onPress={() => select({ ...place, name: place.label })} />)}
      {hits.map((stop, i) => <Row key={stop.id} divider={i > 0 || !!saved.length} title={stop.name} subtitle="Arrêt"
        icon={MapPin} onPress={() => select({ ...stop, stop: stop.id })} />)}
      {sights.map((sight, i) => <Row key={sight.id} divider={i > 0 || !!hits.length || !!saved.length}
        title={sight.name} subtitle={sight.commune} icon={MapPin} onPress={() => select({ name: sight.name, lat: sight.lat, lon: sight.lon })} />)}
      {addresses.map((address, i) => <Row key={`${address.name}/${i}`} divider={i > 0 || !!hits.length || !!saved.length || !!sights.length}
        title={address.name} subtitle="Adresse" icon={Search} onPress={() => select(address)} />)}
    </Card> : null}
    {open && found?.query === query && lookup?.query === query && !saved.length && !hits.length && !sights.length && !addresses.length && !lookup.failed
      ? <Type kind="small" muted>Aucun lieu trouvé. Essaie un arrêt ou une commune.</Type> : null}
    {open && lookup?.query === query && lookup.failed ? <Type kind="small" muted>Les adresses en ligne sont indisponibles. La recherche d’arrêts reste disponible.</Type> : null}
  </View>;
}
