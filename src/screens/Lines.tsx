import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Search, Star } from 'lucide-react-native';
import { categories, normalize } from '../data/gtfs';
import { useTransit } from '../data/state';
import { Badge, Card, Chip, Empty, Field, Loading, NetworkError, PageTitle, Row, Screen, Section } from '../ui/components';
import { routeTone, useColors } from '../ui/theme';
import { linePage } from './shared';

export function Lines() {
  const { lines, prefs, network, loadError } = useTransit();
  const c = useColors();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Toutes');
  const match = normalize(query);
  const shown = lines.filter((line) => (category === 'Toutes' || category === line.category) &&
    normalize(`${line.name} ${line.label}`).includes(match));
  return <Screen>
    <PageTitle title="Lignes" />
    <Field icon={Search} placeholder="Numéro, terminus ou commune" accessibilityLabel="Rechercher une ligne" value={query} onChangeText={setQuery} />
    <View style={styles.filters}>
      {['Toutes', ...categories].map((item) => <Chip key={item} pressed={category === item} onPress={() => setCategory(item)}>{item}</Chip>)}
    </View>
    {loadError ? <NetworkError /> : !network ? <Loading /> : !shown.length ? <Empty title="Aucune ligne trouvée" text="Essayez un autre numéro ou un autre terminus." /> : null}
    {categories.map((name) => {
      const items = shown.filter((line) => line.category === name);
      return items.length ? <Section key={name} title={name}><Card>{items.map((line, i) =>
        <Row key={line.id} divider={i > 0} leading={<Badge line={line} />} title={line.label} tint={routeTone(line.color, c.dark).soft}
          subtitle={line.category === 'Lignes spéciales' && /^\d{3}$/.test(line.name) ? 'Desserte scolaire' : undefined}
          trailing={prefs.lines.includes(line.id) ? <Star accessibilityLabel="Ligne favorite" size={18} color={c.primary} fill={c.lime} /> : undefined}
          onPress={() => linePage(line.id)} />
      )}</Card></Section> : null;
    })}
  </Screen>;
}

const styles = StyleSheet.create({ filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } });
