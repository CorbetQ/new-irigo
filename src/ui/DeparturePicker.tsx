import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { CalendarDays, Clock3, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Platform, StyleSheet, View } from 'react-native';
import { changeDeparturePart, clock, displayDate, localDeparture, parisDate, zone } from '../data/time';
import { useReducedMotion } from './motion';
import { Button, Card, IconButton, Row, Type } from './components';
import { spacing, stroke, useColors } from './theme';

type Part = 'date' | 'time';

export function DeparturePicker({ value, now, lastDay, mode = 'depart', onChange, onError }: {
  value: number; now: number; lastDay?: string; mode?: 'depart' | 'arrive' | 'last'; onChange: (value: number) => void; onError: () => void;
}) {
  const c = useColors();
  const reduced = useReducedMotion();
  const [dialog, setDialog] = useState<{ part: Part; date: Date }>();
  const start = localDeparture(parisDate(now).toString(), '00:00') * 1000;
  const end = lastDay && /^\d{8}$/.test(lastDay)
    ? localDeparture(`${lastDay.slice(0, 4)}-${lastDay.slice(4, 6)}-${lastDay.slice(6, 8)}`, '23:59') * 1000 : undefined;
  const bounds = end !== undefined && end >= start ? { minimumDate: new Date(start), maximumDate: new Date(end) } : {};
  const titles = mode === 'depart' ? { date: 'Date du départ', time: 'Heure du départ' }
    : mode === 'arrive' ? { date: 'Date d’arrivée', time: 'Arrivée au plus tard' } : { date: 'Date de la soirée', time: '' };

  function choose(part: Part) {
    const initial = new Date(part === 'date' && end !== undefined && end >= start ? Math.max(start, Math.min(end, value * 1000)) : value * 1000);
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: initial, mode: part, timeZoneName: zone, is24Hour: true,
        ...(part === 'date' ? bounds : {}),
        positiveButton: { label: 'Valider' }, negativeButton: { label: 'Annuler' }, onError,
        onValueChange: (_, date) => onChange(changeDeparturePart(value, Math.floor(date.getTime() / 1000), part)),
      });
    } else {
      setDialog({ part, date: initial });
    }
  }

  return <>
    <Card>
      <Row icon={CalendarDays} title={displayDate(value)} subtitle={titles.date}
        accessibilityLabel={`${titles.date} · ${displayDate(value)}`} onPress={() => choose('date')} />
      {mode !== 'last' ? <Row divider icon={Clock3} title={clock(value)} subtitle={titles.time}
        accessibilityLabel={`${titles.time} · ${clock(value)}`} onPress={() => choose('time')} /> : null}
    </Card>
    {dialog ? <Modal visible transparent animationType={reduced ? 'none' : 'fade'} onRequestClose={() => setDialog(undefined)}>
      <View style={styles.overlay}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}>
          <View style={styles.header}>
            <Type kind="heading" accessibilityRole="header">{titles[dialog.part]}</Type>
            <IconButton title="Fermer le sélecteur" icon={X} onPress={() => setDialog(undefined)} />
          </View>
          <DateTimePicker mode={dialog.part} value={dialog.date} timeZoneName={zone} locale="fr-FR"
            display={dialog.part === 'date' ? 'inline' : 'spinner'} themeVariant={c.dark ? 'dark' : 'light'}
            {...(dialog.part === 'date' ? bounds : {})}
            onValueChange={(_, date) => setDialog({ part: dialog.part, date })} />
          <Button title="Valider" primary onPress={() => {
            onChange(changeDeparturePart(value, Math.floor(dialog.date.getTime() / 1000), dialog.part));
            setDialog(undefined);
          }} />
        </View>
      </View>
    </Modal> : null}
  </>;
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.md, backgroundColor: '#150B2466' },
  dialog: { width: '100%', maxWidth: 420, borderRadius: 24, borderWidth: stroke.border, padding: spacing.md, gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
