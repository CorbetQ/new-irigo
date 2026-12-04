import { Search } from 'lucide-react-native';
import { useState } from 'react';
import { normalize } from '../data/gtfs';
import { useTransit } from '../data/state';
import { Badge, Card, Field, Row, Type } from '../ui/components';

export function LinePicker({ rail = false, onPick }: { rail?: boolean; onPick: (id: string) => void }) {
  const { lines, prefs } = useTransit();
  const [query, setQuery] = useState('');
  const term = normalize(query.trim());
  const choices = lines.filter((line) => (rail || line.mode !== 2) &&
    (prefs.showSchoolLines || line.category !== 'Lignes scolaires') &&
    (!term || normalize(`${line.name} ${line.label}`).includes(term)))
    .sort((a, b) => Number(prefs.lines.includes(b.id)) - Number(prefs.lines.includes(a.id)) ||
      Number(normalize(b.name) === term) - Number(normalize(a.name) === term)).slice(0, 7);
  return <>
    <Field icon={Search} placeholder="Numéro ou nom de ligne" accessibilityLabel="Rechercher une ligne" value={query} onChangeText={setQuery} />
    {choices.length ? <Card>{choices.map((line, index) => <Row key={line.id} divider={index > 0}
      leading={<Badge line={line} />} title={line.label || line.name} onPress={() => onPick(line.id)} />)}</Card>
      : <Type kind="small" muted>Aucune ligne trouvée</Type>}
  </>;
}
