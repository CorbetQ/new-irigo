import { router, useLocalSearchParams } from 'expo-router';
import { ArrowRight, Bookmark, LocateFixed, MapPin, Pencil, Plus, Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Alert, Linking, StyleSheet, View } from 'react-native';
import { discoveryPlace } from '../data/discovery';
import type { Place } from '../data/journey';
import { isPoint } from '../data/personal';
import { usePlaces } from '../data/places-state';
import { useTransit } from '../data/state';
import { Button, Card, Empty, Field, IconButton, Loading, PageTitle, Row, Screen, Type, Warning } from '../ui/components';
import { TransitMap } from '../ui/TransitMap';
import { PlaceField } from './PlaceField';

export function Places() {
  const { places, error, reload } = usePlaces();
  return <Screen details>
    <PageTitle title="Mes lieux" back action={<IconButton title="Ajouter un lieu" icon={Plus} onPress={() => router.push('/place')} />} />
    {places?.length ? <Card>{places.map((place, index) => <Row key={place.id} divider={index > 0} title={place.label}
      subtitle={place.label !== place.name ? place.name : undefined} icon={Bookmark}
      accessibilityLabel={place.label === place.name ? place.label : `${place.label} · ${place.name}`}
      onPress={() => router.push({ pathname: '/place', params: { id: place.id } })} />)}</Card>
      : error ? <Empty title="Impossible de lire les lieux" action="Réessayer" onPress={reload} />
        : !places ? <Loading /> : <Empty title="Tes lieux importants à portée de main"
          text="Ajoute ton domicile, ton travail ou ton coin préféré. Tu pourras le retrouver sur la carte et dans un itinéraire." />}
    <Button title="Ajouter un lieu" icon={Plus} primary onPress={() => router.push('/place')} />
  </Screen>;
}

function mapPlace(lat?: string, lon?: string): Place | undefined {
  if (!lat?.trim() || !lon?.trim()) return;
  const point = { lat: Number(lat), lon: Number(lon) };
  return isPoint(point) ? { ...point, name: 'Point sur la carte' } : undefined;
}

export function PlaceEditor() {
  const { id, lat, lon, discovery } = useLocalSearchParams<{ id?: string; lat?: string; lon?: string; discovery?: string }>();
  const { places, save, remove, error: loadError } = usePlaces();
  const transit = useTransit();
  const existing = places?.find((item) => item.id === id);
  const suggested = discovery ? discoveryPlace(discovery) : undefined;
  const [position, setPosition] = useState<Place | undefined>(() => existing ?? suggested ?? mapPlace(lat, lon));
  const [label, setLabel] = useState(existing?.label ?? suggested?.name ?? '');
  const [editing, setEditing] = useState(!id);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const seeded = useRef<string | undefined>(existing?.id);
  useEffect(() => {
    if (!existing || seeded.current === existing.id) return;
    seeded.current = existing.id;
    setPosition(existing);
    setLabel(existing.label);
  }, [existing]);

  function close() {
    if (router.canGoBack()) router.back();
    else router.replace('/places');
  }

  async function persist() {
    if (!position || !label.trim() || busy) return;
    setBusy(true);
    setError('');
    try { await save(label, position, existing); close(); }
    catch { setError('Le lieu n’a pas pu être enregistré.'); }
    finally { setBusy(false); }
  }

  function erase() {
    if (!existing) return;
    Alert.alert('Supprimer ce lieu ?', existing.label, [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Supprimer', style: 'destructive', onPress: () => void remove(existing.id).then(close).catch(() => setError('Le lieu n’a pas pu être supprimé.')) },
    ]);
  }

  if (id && !existing) return <Screen details><PageTitle title="Mes lieux" back />
    {!places && !loadError ? <Loading /> : <Empty title="Ce lieu n’est plus disponible" action="Mes lieux" onPress={() => router.replace('/places')} />}
  </Screen>;

  return <Screen details>
    <PageTitle title={editing ? existing ? 'Modifier le lieu' : 'Ajouter un lieu' : existing!.label} back />
    {error ? <Warning text={error} /> : null}
    {editing ? <>
      <Field icon={Bookmark} placeholder="Domicile, travail, coin préféré…" accessibilityLabel="Nom de ce lieu" value={label}
        maxLength={70} onChangeText={setLabel} />
      <PlaceField title="Emplacement" value={position} onChange={setPosition} active />
      {!position ? <Button title="Prendre ma position" icon={LocateFixed}
        onPress={() => void transit.locate((point) => setPosition({ ...point, name: 'Ma position' }))} /> : null}
      {transit.positionState === 'denied' || transit.positionState === 'error' ? <Warning text="La position est indisponible. Tu peux choisir un arrêt ou une adresse." /> : null}
      <Button title="Enregistrer" primary disabled={!position || !label.trim() || busy} onPress={() => void persist()} />
    </> : <>
      <Card><Row title={existing!.name} icon={MapPin} /></Card>
      <TransitMap center={existing!} zoom={16} height={255} places={[existing!]} />
      <Button title="Y aller" icon={ArrowRight} primary onPress={() => router.push({ pathname: '/journey', params: { place: id } })} />
      <View style={styles.actions}>
        <Button title="Modifier" icon={Pencil} onPress={() => setEditing(true)} />
        <Button title="Supprimer" icon={Trash2} onPress={erase} />
      </View>
    </>}
  </Screen>;
}

const styles = StyleSheet.create({ actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', gap: 10 } });
