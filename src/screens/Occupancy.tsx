import { UsersRound, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { occupancyLabels, readOccupancy, reportOccupancy, type Occupancy, type OccupancyLevel, type Run } from '../data/occupancy';
import { useTransit } from '../data/state';
import { clock } from '../data/time';
import { Badge, Chip, IconButton, Type, Warning } from '../ui/components';
import { useReducedMotion } from '../ui/motion';
import { spacing, stroke, useColors } from '../ui/theme';

export function OccupancyInfo({ run, canReport = false }: { run: Run; canReport?: boolean }) {
  const [fresh, setFresh] = useState<{ run: string; data?: Occupancy; failed?: boolean }>();
  const [round, setRound] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const key = `${run.trip}/${run.date}`;
  useEffect(() => {
    let active = true;
    function refresh() {
      void readOccupancy(run).then((data) => { if (active) setFresh({ run: key, data }); })
        .catch(() => { if (active) setFresh({ run: key, failed: true }); });
    }
    refresh();
    const poll = setInterval(refresh, 30_000);
    return () => { active = false; clearInterval(poll); };
  }, [run.trip, run.date, round]);
  const data = fresh?.run === key ? fresh.data : undefined;

  async function report(level: OccupancyLevel) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await reportOccupancy(run, level);
      setRound((value) => value + 1);
      setSent(true);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Ton signalement n’a pas pu être envoyé.');
    } finally { setBusy(false); }
  }

  return <View style={styles.group}>
    <Type kind="small">{fresh?.run !== key ? 'Vérification de l’affluence…' : fresh.failed ? 'Affluence indisponible' :
      data?.level ? occupancyLabels[data.level] : 'Aucun signalement récent pour cette course.'}</Type>
    {data?.votes && data.seen ? <Type kind="caption" muted>
      {`${data.votes} signalement${data.votes === 1 ? '' : 's'} · dernier à ${clock(data.seen)}`}
    </Type> : null}
    {canReport ? <>
      <View style={styles.chips}>{(Object.keys(occupancyLabels) as OccupancyLevel[]).map((level) =>
        <Chip key={level} onPress={busy || sent ? undefined : () => void report(level)}>{occupancyLabels[level]}</Chip>)}</View>
      <Type kind="caption" muted>{sent ? 'Signalement envoyé. Merci !' : 'Ton signalement est anonyme et visible pendant 35 minutes.'}</Type>
    </> : null}
    {error ? <Warning text={error} /> : null}
  </View>;
}

export function OccupancySheet({ run, title, canReport, onClose }: {
  run: Run; title: string; canReport?: boolean; onClose: () => void;
}) {
  const { lineById } = useTransit();
  const c = useColors();
  const inset = useSafeAreaInsets();
  const reduced = useReducedMotion();
  return <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={onClose}>
    <View style={styles.backdrop}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} />
      <View accessibilityViewIsModal style={[styles.sheet, { backgroundColor: c.bg, borderColor: c.border, paddingBottom: inset.bottom + spacing.md }]}>
        <View style={styles.header}>
          <UsersRound color={c.primary} size={25} strokeWidth={stroke.activeIcon} />
          <Type kind="heading" style={styles.grow}>Affluence à bord</Type>
          <IconButton title="Fermer l’affluence" icon={X} onPress={onClose} />
        </View>
        <View style={styles.header}>
          {run.route ? <Badge compact line={lineById.get(run.route)} fallback={run.route} /> : null}
          <Type kind="small" style={styles.grow}>{title}</Type>
        </View>
        <OccupancyInfo run={run} canReport={canReport} />
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#150B2466' },
  sheet: { borderWidth: stroke.border, borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 18, gap: 12 },
  group: { gap: 6 }, header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, grow: { flex: 1, minWidth: 0 },
});
