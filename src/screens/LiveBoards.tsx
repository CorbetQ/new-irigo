import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Bell, CalendarDays, Clock3, MapPin, Plus, RadioTower, Search, Settings2, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, AppState, Linking, Platform, StyleSheet, View } from 'react-native';
import { activeBoards, allowBoardNotices, boardNoticesAllowed, reminderOnly } from '../data/live-board-runtime';
import { useLiveBoards } from '../data/live-board-state';
import { boardDepartureLabel, boardDirections, boardDurations, boardWindows, validBoardTime, weekdays, type BoardLine, type LiveBoard } from '../data/live-board';
import { departureDestination } from '../data/destination';
import { exactBoardAlarms, openBoardAlarmSettings } from '../data/native-board';
import { groupStops, lineTitle, platformServices, platforms, searchStops, type Stop } from '../data/network';
import { createPersonalId } from '../data/personal-store';
import { useTransit } from '../data/state';
import { Badge, Button, Card, Chip, Empty, Field, Loading, PageTitle, Row, Screen, Section, Type, Warning } from '../ui/components';
import { stroke, useColors } from '../ui/theme';
import { useQuery } from './shared';

const standardDays = [1, 2, 3, 4, 5];
const freshBoard: Omit<LiveBoard, 'id' | 'updatedAt'> = { title: '', time: '07:30', days: standardDays, duration: 60, enabled: true, lines: [] };
const edit = (id?: string) => router.push(id ? { pathname: '/live-board', params: { id } } : '/live-board');

function daysLabel(days: number[]) {
  if (days.length === 7) return 'Tous les jours';
  if (days.join() === standardDays.join()) return 'Du lundi au vendredi';
  if (days.join() === '6,7') return 'Le week-end';
  return days.map((day) => weekdays[day - 1]).join(' ');
}

export function LiveBoards() {
  const { boards, loadError, syncError, reload } = useLiveBoards();
  const { now, network, live, lineById } = useTransit();
  const c = useColors();
  const enabled = !!boards?.some((board) => board.enabled);
  const [notices, setNotices] = useState<boolean>();
  const [exact, setExact] = useState<boolean>();
  const [error, setError] = useState('');
  const { value: current } = useQuery(() => network && boards ? activeBoards(boards, network, now, live.trip) : undefined,
    [boards, network, live.trip, now]);

  useFocusEffect(useCallback(() => {
    if (!enabled || Platform.OS === 'web') return;
    function check() {
      void boardNoticesAllowed().then(setNotices).catch(() => {});
      if (Platform.OS === 'android') void exactBoardAlarms().then(setExact).catch(() => {});
    }
    check();
    const sub = AppState.addEventListener('change', (state) => { if (state === 'active') check(); });
    return () => sub.remove();
  }, [enabled]));

  return <Screen details>
    <PageTitle title="Tableau Live" back />
    <Button title="Nouveau tableau" icon={Plus} primary onPress={() => edit()} />
    {loadError ? <Empty title="Tableaux indisponibles" action="Réessayer" onPress={() => void reload()} /> : !boards ? <Loading label="Chargement des tableaux" />
      : boards.length ? boards.map((board) => {
        const active = board.enabled && current?.find((item) => item.boardId === board.id && item.endsAt > now);
        const rows = active ? active.rows : [];
        const header = { backgroundColor: active ? c.turquoise : board.enabled ? c.lavender : c.sunken, borderColor: c.border };
        const heading = { color: board.enabled ? c.popInk : c.ink };
        return <Card key={board.id}>
          <View style={[styles.boardHeader, header]}>
            <View style={styles.horizontal}>
              <Type kind="heading" style={[styles.grow, heading]}>{board.title}</Type>
              <Chip tone={active ? 'live' : undefined}>{active ? 'En cours' : board.enabled ? 'Programmé' : 'En pause'}</Chip>
            </View>
            <Type kind="title" style={heading}>{board.time}</Type>
            <Type kind="small" style={heading}>{`${daysLabel(board.days)} · ${board.duration} min`}</Type>
          </View>
          {board.lines.map((line, index) => {
            const row = rows[index];
            const departures = row?.departures.filter(({ time }) => time > now).slice(0, 3);
            return <Row key={line.route} divider={index > 0} leading={<Badge line={lineById.get(line.route)} fallback={line.name} />}
              title={line.stopName} subtitle={`Vers ${departureDestination(line.direction).name}`}
              trailing={row ? <View style={styles.times}>{departures?.length ? departures.map((item) =>
                <View key={item.trip} style={styles.departure}>
                  <View>
                    <Chip tone={item.live && active && now < active.liveUntil ? 'live' : undefined}>{boardDepartureLabel(item.time, now)}</Chip>
                  </View>
                  {item.via ? <Type kind="caption" muted style={styles.via}>{`via ${item.via}`}</Type> : null}
                </View>)
                : <Type kind="caption" muted>{row.covered ? 'Aucun départ' : 'Indisponible'}</Type>}</View> : undefined} />;
          })}
          <Row divider icon={Settings2} title="Modifier ce tableau" onPress={() => edit(board.id)} />
        </Card>;
      }) : <Empty title="Des départs pile quand il faut"
        text="Choisis jusqu’à deux lignes, leurs arrêts et leurs directions. Programme un tableau pour l’aller, un autre pour le retour." />}
    {enabled && notices === false ? <>
      <Warning text={Platform.OS === 'android' ? 'Active les notifications pour afficher tes départs sur l’écran verrouillé.'
        : 'Autorise les notifications pour recevoir un rappel quand un tableau démarre sans Live Update.'} />
      <Button title="Réglages des notifications" icon={Bell} onPress={() => void Linking.openSettings().catch(() => setError('Les réglages du téléphone sont indisponibles.'))} />
    </> : null}
    {enabled && Platform.OS === 'android' && exact === false ? <Button title="Autoriser les horaires précis" icon={Clock3} onPress={() => {
      void openBoardAlarmSettings().then((opened) => { if (!opened) setError('Les réglages des alarmes précises sont indisponibles.'); })
        .catch(() => setError('Les réglages des alarmes précises sont indisponibles.'));
    }} /> : null}
    {enabled && reminderOnly ? <Type kind="small" muted>Sur cette version d’iOS, un rappel ouvre le tableau et lance le Live Update pendant le créneau.</Type> : null}
    {error || syncError ? <Warning text={error || 'La programmation n’a pas pu être actualisée. Elle sera réessayée automatiquement.'} /> : null}
  </Screen>;
}

export function EditLiveBoard() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { boards, loadError, reload } = useLiveBoards();
  const board = boards?.find((item) => item.id === id);
  if (id && !board) return <Screen details>
    <PageTitle title="Modifier un tableau" back />
    {loadError ? <Empty title="Tableaux indisponibles" action="Réessayer" onPress={() => void reload()} />
      : boards ? <Empty title="Ce tableau n’existe plus" /> : <Loading />}
  </Screen>;
  return <BoardEditor key={id ?? 'new'} initial={board} />;
}

function BoardEditor({ initial }: { initial?: LiveBoard }) {
  const { save, remove } = useLiveBoards();
  const { network, now, lineById } = useTransit();
  const [draft, setDraft] = useState(() => initial ?? freshBoard);
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [stop, setStop] = useState<Stop>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const query = search.trim();
  const time = draft.time.trim().replace(/^(\d):/, '0$1:');
  const valid = draft.title.trim() && validBoardTime(time) && draft.days.length > 0 && draft.lines.length > 0;
  const next = initial && draft.enabled && validBoardTime(time)
    ? boardWindows({ ...initial, ...draft, time }, now).find((window) => window.startsAt > now) : undefined;
  const { value: results, failed: searchFailed } = useQuery(() => network && picking && !stop && query.length >= 2
    ? searchStops(network.reader, query, 65).then((stops) => ({ query, stops: groupStops(stops, 10) })) : undefined, [network, picking, stop, query]);
  const { value: variants, failed: variantsFailed } = useQuery(async () => {
    if (!network || !stop) return undefined;
    const group = await platforms(network.reader, stop);
    return { stop: stop.id, rows: await platformServices(network.reader, group.map(({ id }) => id)) };
  }, [network, stop]);
  const choices = useMemo(() => {
    if (!stop || variants?.stop !== stop.id) return;
    return boardDirections(variants.rows).flatMap((choice): BoardLine[] => {
      const line = lineById.get(choice.route);
      if (!line || draft.lines.some(({ route }) => route === line.id)) return [];
      return [{ ...choice, name: line.name, stopName: stop.name }];
    });
  }, [variants, lineById, stop, draft.lines]);

  useEffect(() => { if (!picking) { setSearch(''); setStop(undefined); } }, [picking]);

  function choose(line: BoardLine) {
    setDraft((old) => old.lines.length < 2 && !old.lines.some(({ route }) => route === line.route) ? { ...old, lines: [...old.lines, line] } : old);
    setPicking(false);
  }

  async function finish() {
    if (!valid || busy) return;
    setBusy(true);
    setError('');
    try {
      if (draft.enabled && !initial?.enabled) await allowBoardNotices().catch(() => {});
      await save({ ...draft, time, id: initial?.id ?? await createPersonalId(), updatedAt: Date.now() });
      router.canGoBack() ? router.back() : router.replace('/live-boards');
    } catch { setError('Impossible d’enregistrer ce tableau. Réessaie.'); }
    finally { setBusy(false); }
  }

  function askDelete() {
    if (!initial || busy) return;
    Alert.alert('Supprimer ce tableau ?', initial.title, [{ text: 'Annuler', style: 'cancel' }, {
      text: 'Supprimer', style: 'destructive', onPress: () => {
        setBusy(true);
        void remove(initial.id).then(() => {
          router.canGoBack() ? router.back() : router.replace('/live-boards');
        }).catch(() => setError('Impossible de supprimer ce tableau.')).finally(() => setBusy(false));
      },
    }]);
  }

  return <Screen details>
    <PageTitle title={initial ? 'Modifier le tableau' : 'Nouveau tableau'} back />
    <Field placeholder="Nom du tableau" accessibilityLabel="Nom du tableau" maxLength={48} value={draft.title}
      onChangeText={(title) => setDraft((old) => ({ ...old, title }))} returnKeyType="done" />
    <Section title="Quand ?">
      <Field icon={Clock3} placeholder="Heure de début · HH:mm" accessibilityLabel="Heure de début · HH:mm" maxLength={5} value={draft.time}
        keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'default'} returnKeyType="done"
        onChangeText={(value) => setDraft((old) => ({ ...old, time: value }))} />
      <View style={styles.chips}>{weekdays.map((label, index) => {
        const day = index + 1;
        return <Chip key={day} pressed={draft.days.includes(day)} onPress={() => setDraft((old) => ({
          ...old, days: old.days.includes(day) ? old.days.filter((item) => item !== day) : [...old.days, day].sort((a, b) => a - b),
        }))}>{label}</Chip>;
      })}</View>
      <View style={styles.chips}>{boardDurations.map((duration) => <Chip key={duration} pressed={draft.duration === duration}
        onPress={() => setDraft((old) => ({ ...old, duration }))}>{`${duration} min`}</Chip>)}</View>
      {next ? <Type kind="caption" muted>{`Prochain créneau le ${new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' }).format(next.startsAt * 1000)}`}</Type> : null}
    </Section>
    <Section title="Lignes, jusqu’à deux">
      {draft.lines.length ? <Card>{draft.lines.map((line, index) => <Row key={line.route} divider={index > 0}
        leading={<Badge line={lineById.get(line.route)} fallback={line.name} />} title={line.stopName} subtitle={`Vers ${departureDestination(line.direction).name}`}
        trailing={<Chip onPress={() => setDraft((old) => ({ ...old, lines: old.lines.filter((item) => item.route !== line.route) }))}>Retirer</Chip>} />)}</Card> : null}
      {draft.lines.length < 2 && !picking ? <Button title="Ajouter une ligne" icon={Plus} onPress={() => setPicking(true)} /> : null}
      {picking ? <>
        {stop ? <Card><Row icon={MapPin} title={stop.name} subtitle="Choisis une ligne et son terminus" onPress={() => setStop(undefined)} /></Card> :
          <Field icon={Search} placeholder="Chercher mon arrêt" accessibilityLabel="Chercher mon arrêt" value={search} onChangeText={setSearch} autoFocus />}
        {stop ? variantsFailed ? <Warning text="Les lignes de cet arrêt sont indisponibles." /> : !choices ? <Loading />
          : choices.length ? <Card>{choices.map((line, i) => <Row key={`${line.route}/${line.direction}`} divider={i > 0}
            leading={<Badge line={lineById.get(line.route)} />} title={lineTitle(lineById.get(line.route), line.name)}
            subtitle={line.direction} onPress={() => choose(line)} />)}</Card>
          : <Type kind="small" muted>Aucune autre ligne à cet arrêt.</Type>
          : searchFailed ? <Warning text="La recherche d’arrêts a échoué." />
          : query.length >= 2 && results?.query === query ? results.stops.length ? <Card>{results.stops.map((item, i) => <Row key={item.id} divider={i > 0}
            icon={MapPin} title={item.name} onPress={() => setStop(item)} />)}</Card> : <Type kind="small" muted>Aucun arrêt trouvé.</Type> : null}
        <Button title="Fermer la recherche" onPress={() => setPicking(false)} />
      </> : null}
    </Section>
    <Card><Row icon={CalendarDays} title={draft.enabled ? 'Programmation activée' : 'Programmation en pause'}
      trailing={<Chip pressed={draft.enabled} onPress={() => setDraft((old) => ({ ...old, enabled: !old.enabled }))}>{draft.enabled ? 'Activée' : 'En pause'}</Chip>} /></Card>
    {error ? <Warning text={error} /> : null}
    <Button title="Enregistrer le tableau" icon={RadioTower} primary disabled={!valid || busy} onPress={() => void finish()} />
    {initial ? <Button title="Supprimer le tableau" icon={Trash2} disabled={busy} onPress={askDelete} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  boardHeader: { borderBottomWidth: stroke.border, padding: 14, gap: 5 },
  horizontal: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1 },
  times: { gap: 5, alignItems: 'flex-end', maxWidth: '42%' },
  departure: { alignItems: 'flex-end', gap: 1 },
  via: { textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
});
