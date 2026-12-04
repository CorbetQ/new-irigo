import { Bell, Download, Share2 } from 'lucide-react-native';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Alert, Platform, Share, StyleSheet, View } from 'react-native';
import type { Journey, Place } from '../data/journey';
import { journeyMap } from '../data/journey-map';
import type { Reader } from '../data/network';
import { downloadTripMap, removeTripMap } from '../data/offline-map';
import { setTrafficRefresh } from '../data/notifications';
import { createPersonalId } from '../data/personal-store';
import { useTransit } from '../data/state';
import { nowSeconds } from '../data/time';
import type { TripPlan } from '../data/trip-plan';
import { addTripReminder, reminderLabel, saveTripMap } from '../data/trip-reminders';
import { sharedTripURL } from '../data/trip-share';
import { Button, Chip, IconButton, Type, Warning } from '../ui/components';
import { useColors } from '../ui/theme';

export function TripActions({ journey, origin, destination, timetable, graph }: {
  journey: Journey; origin: Place; destination: Place; timetable: Reader; graph: Reader;
}) {
  const { lineById, live, now } = useTransit();
  const c = useColors();
  const [choosing, setChoosing] = useState(false);
  const [margin, setMargin] = useState(3);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [saved, setSaved] = useState<TripPlan>();
  const [error, setError] = useState('');
  const pending = useRef(false);

  async function perform(kind: 'reminder' | 'map') {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      let plan = saved ?? { id: await createPersonalId(), createdAt: nowSeconds(), journey, origin, destination };
      if (kind === 'reminder') {
        setSaved(await addTripReminder(plan, margin, live.trip));
        void setTrafficRefresh(true).catch(() => {});
        setChoosing(false);
      } else {
        const tracks = plan.tracks ?? await journeyMap(timetable, graph, journey, origin, destination);
        if (!tracks.some(({ path }) => path.length >= 2)) throw new Error('Le tracé de ce trajet est indisponible.');
        plan = await saveTripMap({ ...plan, tracks });
        setSaved(plan);
        setProgress(0);
        const map = await downloadTripMap(plan.id, origin, destination, tracks, c.dark, setProgress);
        try { setSaved(await saveTripMap({ ...plan, map })); }
        catch (error) { await removeTripMap(map).catch(() => {}); throw error; }
      }
    } catch (error) {
      setError(kind === 'map' ? 'Le fond de carte n’a pas pu être téléchargé. Réessaie avec une connexion.'
        : error instanceof Error ? error.message : 'Le rappel est indisponible.');
    } finally { pending.current = false; setBusy(false); setProgress(undefined); }
  }

  function share() {
    setError('');
    Alert.alert('Partager ce trajet ?', 'Le lien inclut les lieux de départ et d’arrivée, les horaires et les étapes.', [
      { text: 'Annuler', style: 'cancel' },
      { text: 'Partager', onPress: () => {
        void (async () => {
          const url = sharedTripURL(journey, origin, destination, lineById);
          await Share.share({ message: url });
        })().catch(() => setError('Le lien du trajet n’a pas pu être partagé.'));
      } },
    ]);
  }

  const reminder = saved && reminderLabel(saved, now);
  if (Platform.OS === 'web') return null;
  return <>
    <View style={styles.row}>
      <IconButton title="Programmer un rappel de départ" icon={Bell} selected={choosing || !!reminder} onPress={() => setChoosing(!choosing)} />
      <IconButton title="Télécharger le trajet et la carte" icon={Download} selected={!!saved?.map}
        onPress={() => saved?.map ? router.push({ pathname: '/planned-trips', params: { id: saved.id } }) : void perform('map')} />
      <IconButton title="Partager le trajet" icon={Share2} onPress={share} />
      {progress !== undefined ? <Type kind="small" accessibilityLiveRegion="polite">{`Carte · ${progress} %`}</Type> :
        saved?.map ? <Chip tone="live">Carte téléchargée</Chip> : null}
      {reminder ? <Chip>{reminder}</Chip> : null}
    </View>
    {choosing ? <View style={styles.choices}>
      <Type kind="small">Marge avant de partir à pied</Type>
      <View style={styles.row}>{[0, 3, 5, 10, 15].map((value) => <Chip key={value} pressed={margin === value}
        onPress={() => setMargin(value)}>{`${value} min`}</Chip>)}</View>
      <Button title="Programmer le rappel" primary disabled={busy} onPress={() => void perform('reminder')} />
    </View> : null}
    {error ? <Warning text={error} /> : null}
  </>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 }, choices: { gap: 7 },
});
