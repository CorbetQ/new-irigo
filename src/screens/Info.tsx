import { useState } from 'react';
import { router } from 'expo-router';
import { Linking, StyleSheet, View } from 'react-native';
import { ArrowUpRight, Bell, Construction, Megaphone } from 'lucide-react-native';
import { isFresh, noticeState, type Notice } from '../data/realtime';
import { displayLineIds } from '../data/line-five';
import { getStop } from '../data/network';
import { useQuery } from './shared';
import { useTransit } from '../data/state';
import { clock, displayDate } from '../data/time';
import { Badge, Button, Card, Chip, Empty, IconButton, PageTitle, Screen, Section, Type, Warning } from '../ui/components';
import { stroke, useColors } from '../ui/theme';
import { affectsFavorites, favoritePlatforms } from '../data/traffic';

export function NoticeCard({ notice }: { notice: Notice }) {
  const { lineById, now, network } = useTransit();
  const { value: stops } = useQuery(() => network && notice.stops.length ? Promise.all(notice.stops.map((id) => getStop(network.reader, id))) : undefined, [network, notice.stops]);
  const stopNames = [...new Set(stops?.flatMap((stop) => stop?.name ?? []) ?? [])];
  const c = useColors();
  const [expanded, setExpanded] = useState(false);
  return <Card><View style={styles.notice}>
    <View style={styles.noticeHead}>
      <View style={[styles.noticeIcon, { backgroundColor: c.alertBg }]}>
        {notice.category === 'Travaux' ? <Construction size={19} strokeWidth={stroke.icon} color={c.alert} />
          : <Megaphone size={18} strokeWidth={stroke.icon} color={c.alert} />}
      </View>
      <View style={styles.grow}><Type>{notice.title}</Type><Type kind="small" muted>{notice.category}</Type></View>
    </View>
    {notice.routes.length ? <View style={styles.filters}>{displayLineIds(notice.routes).map((id) =>
      <Badge key={id} line={lineById.get(id)} fallback={id} />)}</View> : null}
    {notice.general ? <Type kind="small" muted>Ensemble du réseau</Type> : null}
    {notice.stops.length ? <Type kind="small" muted>{stopNames.length ? stopNames.join(' · ') : `${notice.stops.length} quai(s) concerné(s)`}</Type> : null}
    {notice.periods.filter((range) => !range.end || range.end > now).map(({ start, end }, i) => {
      const label = start && end ? `Du ${displayDate(start)} à ${clock(start)} au ${displayDate(end)} à ${clock(end)}`
        : start ? `À partir du ${displayDate(start)} à ${clock(start)}` : end ? `Jusqu’au ${displayDate(end)} à ${clock(end)}` : '';
      return label ? <Type key={i} kind="small" muted>{label}</Type> : null;
    })}
    {notice.description ? <Type kind="small" numberOfLines={expanded ? undefined : 3}>{notice.description}</Type> : null}
    {notice.description.length > 110 ? <Chip pressed={expanded} onPress={() => setExpanded(!expanded)}>{expanded ? 'Réduire le détail' : 'Lire la suite'}</Chip> : null}
    {notice.url ? <Button title="Consulter le détail officiel" icon={ArrowUpRight} trailing onPress={() => void Linking.openURL(notice.url!).catch(() => {})} /> : null}
  </View></Card>;
}

const filters = ['Toutes', 'Travaux', 'Mouvements sociaux', 'Incidents', 'Autres perturbations'];

export function Info() {
  const { notices, live, now, prefs, lines, network } = useTransit();
  const [filter, setFilter] = useState('Toutes');
  const [favorite, setFavorite] = useState(false);
  const [line, setLine] = useState('');
  const { value: favoriteStops } = useQuery(() => network && favorite && prefs.stops.length
    ? favoritePlatforms(network.reader, prefs.stops) : undefined, [network, favorite, prefs.stops]);
  const fresh = isFresh(live.alert, 'alert', now);
  const relevantLines = new Set(displayLineIds(notices.flatMap((notice) => notice.routes)));
  const selected = notices.filter((item) =>
    (filter === 'Toutes' || item.category === filter) &&
    (!favorite || affectsFavorites(item, { lines: prefs.lines, stops: favoriteStops ?? prefs.stops })) &&
    (!line || item.general || displayLineIds(item.routes).includes(line)));
  const active = selected.filter((item) => noticeState(item, now) === 'active');
  const upcoming = selected.filter((item) => noticeState(item, now) === 'upcoming');
  const stamp = live.alert?.header.timestamp;
  return <Screen refresh>
    <PageTitle title="Infos trafic" subtitle={fresh ? 'État du réseau Irigo' : undefined}
      action={<IconButton title="Notifications trafic" icon={Bell} selected={prefs.traffic !== 'off'} onPress={() => router.push('/traffic-settings')} />} />
    {!fresh ? <Warning text={stamp ? `Dernières alertes enregistrées le ${displayDate(stamp)} à ${clock(stamp)}. Actualisation indisponible.`
      : 'Les alertes en direct sont indisponibles pour le moment.'} /> : null}
    <View style={styles.filters}>
      {filters.map((item) => <Chip key={item} pressed={filter === item} onPress={() => setFilter(item)}>{item}</Chip>)}
      <Chip pressed={favorite} onPress={() => setFavorite(!favorite)}>Mes favoris</Chip>
    </View>
    {relevantLines.size || line ? <Section title="Filtrer par ligne"><View style={styles.filters}>
      <Chip pressed={!line} onPress={() => setLine('')}>Toutes les lignes</Chip>
      {lines.filter((item) => relevantLines.has(item.id) || item.id === line).map((item) =>
        <Chip key={item.id} pressed={line === item.id} onPress={() => setLine(line === item.id ? '' : item.id)}>{item.name}</Chip>
      )}
    </View></Section> : null}
    {active.length ? <Section title="En cours">{active.map((item) => <NoticeCard key={item.id} notice={item} />)}</Section> : null}
    {upcoming.length ? <Section title="À venir">{upcoming.map((item) => <NoticeCard key={item.id} notice={item} />)}</Section> : null}
    {!active.length && !upcoming.length ? <Empty title={fresh ? 'Aucune perturbation signalée' : 'Aucune alerte disponible'}
      text={filter !== 'Toutes' || favorite || !!line ? 'Aucune alerte ne correspond à ces filtres.' : undefined} /> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  grow: { flex: 1 },
  notice: { padding: 15, gap: 12 },
  noticeHead: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  noticeIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderRadius: 13 },
});
