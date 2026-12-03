import { router } from 'expo-router';
import { ArrowLeft, ArrowRight, CalendarDays, Clock, Coffee, Footprints, Route, Share2, Sparkles, TramFront, type LucideIcon } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Share, StyleSheet, View } from 'react-native';
import { annualStats } from '../data/personal';
import { nowSeconds, parisDate } from '../data/time';
import { Button, Chip, Empty, IconButton, Loading, PageTitle, Screen, Type, Warning } from '../ui/components';
import { BounceIn, useReducedMotion } from '../ui/motion';
import { stroke, useColors } from '../ui/theme';
import { useTripHistory } from './Trips';

const number = new Intl.NumberFormat('fr-FR');
const km = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
type StatPage = { icon: LucideIcon; title: string; headline: string; caption: string; items?: { label: string; value: string }[] };

function pagesFor(stats: ReturnType<typeof annualStats>, year: number): StatPage[] {
  const line = stats.lines[0];
  const stop = stats.stops[0];
  return [
    { icon: Sparkles, title: `Mon année en route · ${year}`, headline: `${number.format(stats.trips)} trajets`,
      caption: stats.trips === 1 ? 'Chaque grande aventure commence par un premier arrêt.' : 'Autant de fois où Angers t’a vu passer.' },
    { icon: Clock, title: 'Temps de trajet suivi', headline: `${number.format(stats.minutes)} min`,
      caption: 'Le temps entre l’ouverture du suivi et ton arrivée, attente comprise.',
      items: [{ label: 'Ton plus long suivi', value: `${number.format(stats.longest)} min` }, { label: 'Jours avec un trajet', value: number.format(stats.activeDays) }] },
    { icon: TramFront, title: 'La ligne qui te connaît', headline: line ? `Ligne ${line.name}` : 'Tout à pied',
      caption: line ? `${line.count} montées. À ce stade, le quai pourrait te tutoyer.` : 'Les lignes Irigo ont pris un jour de congé dans ce récap.',
      items: stats.lines.slice(1, 4).map(({ name, count }) => ({ label: `Ligne ${name}`, value: `${count} montée${count > 1 ? 's' : ''}` })) },
    { icon: Route, title: 'Correspondance en vue', headline: `${number.format(stats.connected)} changements`,
      caption: stop ? `Ton arrêt le plus fréquent est ${stop.name}. Il mérite presque une carte de fidélité.` : 'Les meilleures correspondances sont parfois celles qu’on n’a pas à faire.',
      items: [{ label: 'Montées en tram', value: number.format(stats.tram) }, { label: 'Montées en bus', value: number.format(stats.bus) },
        { label: 'Montées au total', value: number.format(stats.boardings) }] },
    { icon: Footprints, title: 'Les semelles ont bossé', headline: `≈ ${km.format(stats.walkMeters / 1000)} km`,
      caption: 'Distance à pied estimée à partir des itinéraires enregistrés.',
      items: [{ label: 'Trajets entièrement à pied', value: number.format(stats.walkedOnly) }] },
    { icon: CalendarDays, title: 'Ton rythme angevin', headline: stats.day?.name ?? 'Au fil des jours',
      caption: 'Ton jour le plus actif. Même le calendrier commence à reconnaître tes habitudes.',
      items: [{ label: 'Série de jours consécutifs', value: `${stats.streak} j` }, { label: 'Départs avant 7 h', value: String(stats.early) },
        { label: 'Départs après 22 h', value: String(stats.late) }] },
    { icon: Coffee, title: 'Statistique franchement discutable', headline: `${Math.floor(stats.minutes / 8)} cafés`,
      caption: 'En supposant huit minutes par café. La science du trajet accepte les pauses, et les expressos.' },
  ];
}

export function Recap() {
  const c = useColors();
  const reduced = useReducedMotion();
  const { history, error } = useTripHistory();
  const currentYear = parisDate(nowSeconds()).year;
  const [year, setYear] = useState(currentYear);
  const [index, setIndex] = useState(0);
  const years = [...new Set([currentYear, ...(history ?? []).map((trip) => parisDate(trip.finishedAt).year)])].sort((a, b) => b - a);
  const stats = useMemo(() => annualStats(history ?? [], year), [history, year]);
  const pages = pagesFor(stats, year);
  const page = pages[index];
  const Icon = page.icon;
  const colors = [c.lime, c.turquoise, c.coral, c.lavender];

  function share() {
    const headline = `${stats.trips} trajets, ${stats.minutes} min de suivi et environ ${km.format(stats.walkMeters / 1000)} km à pied selon mes itinéraires.`;
    void Share.share({ message: `Mon année en route à Angers · ${year}\n${headline}` }).catch(() => {});
  }

  return <Screen details>
    <PageTitle title="Mon année en route" back />
    {years.length > 1 ? <View style={styles.years}>{years.map((item) => <Chip key={item} pressed={item === year}
      onPress={() => { setYear(item); setIndex(0); }}>{String(item)}</Chip>)}</View> : null}
    {error ? <Warning text="Impossible de lire les trajets enregistrés." /> : null}
    {!history && !error ? <Loading /> : null}
    {history && !stats.trips ? <Empty title={`Le récap ${year} attend son premier trajet`}
      text="Un trajet terminé dans le suivi suffit pour commencer à écrire ton année."
      action="Mes trajets" onPress={() => router.dismissTo('/trips')} /> : null}
    {stats.trips ? <>
      <View style={styles.pages} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: pages.length, now: index + 1 }}>
        {pages.map((item, pageIndex) => <View key={item.title} style={[styles.tick, {
          backgroundColor: pageIndex <= index ? c.primary : c.sunken,
        }]} />)}
      </View>
      <BounceIn identity={`${year}-${index}`} reduced={reduced} style={[styles.story, { backgroundColor: colors[index % colors.length], borderColor: c.border }]}>
        <View style={styles.storyHead}>
          <Type kind="small" style={[styles.label, { color: c.popInk }]}>{page.title}</Type>
          <Icon size={34} strokeWidth={stroke.activeIcon} color={c.popInk} />
        </View>
        <Type kind="title" style={[styles.headline, { color: c.popInk }]}>{page.headline}</Type>
        <Type style={{ color: c.popInk }}>{page.caption}</Type>
        {page.items?.map((metric) => <View key={metric.label} style={[styles.metric, { borderColor: c.popInk }]}>
          <Type kind="small" style={[styles.label, { color: c.popInk }]}>{metric.label}</Type>
          <Type kind="heading" style={{ color: c.popInk }}>{metric.value}</Type>
        </View>)}
      </BounceIn>
      <View style={styles.actions}>
        <IconButton title="Page précédente" icon={ArrowLeft} onPress={() => setIndex((value) => Math.max(0, value - 1))} />
        <Type kind="small" muted>{`${index + 1} sur ${pages.length}`}</Type>
        <IconButton title="Page suivante" icon={ArrowRight} onPress={() => setIndex((value) => Math.min(pages.length - 1, value + 1))} />
      </View>
      <Button title="Partager mes chiffres" icon={Share2} onPress={share} />
    </> : null}
  </Screen>;
}

const styles = StyleSheet.create({
  years: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pages: { flexDirection: 'row', gap: 5 },
  tick: { flex: 1, height: 5, borderRadius: 4 },
  story: { borderWidth: stroke.border, borderRadius: 28, padding: 21, gap: 16, minHeight: 340, justifyContent: 'center' },
  storyHead: { gap: 13, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headline: { fontSize: 50, letterSpacing: -2 },
  label: { flex: 1 },
  metric: { borderTopWidth: 1, paddingTop: 4, flexDirection: 'row', alignItems: 'center', gap: 8 },
  actions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
