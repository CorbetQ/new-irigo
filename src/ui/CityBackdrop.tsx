import { useMemo } from 'react';
import { Linking, StyleSheet } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { cityBackdropCenter, type PlanFeature } from '../data/station-plan';
import { Type } from './components';
import { useColors } from './theme';

const empty: PlanFeature[] = [];

export function CityBackdrop({ features = empty }: { features?: PlanFeature[] }) {
  const c = useColors();
  const palette = c.dark
    ? { park: '#36274A', water: '#3A2C50', avenue: '#4C3960', street: '#402F56', credit: '#D5C4E9' }
    : { park: '#E8DEF3', water: '#DFD0EF', avenue: '#FDF8FF', street: '#F8F1FC', credit: '#5D496D' };
  const paths = useMemo(() => {
    const layers = { park: '', water: '', banks: '', avenue: '', street: '' };
    for (const { kind, area, points } of features) {
      const layer = kind === 'green' ? 'park' : kind === 'water' ? (area ? 'banks' : 'water') : kind === 'street' ? 'street' : 'avenue';
      const pointsText = points.map(({ lat, lon }) => {
        const x = 200 + (lon - cityBackdropCenter.lon) * 12_120;
        const y = 110 - (lat - cityBackdropCenter.lat) * 17_950;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      });
      layers[layer] += `M${pointsText.join('L')}${area ? 'Z' : ''}`;
    }
    return layers;
  }, [features]);
  if (!features.length) return null;
  return <>
    <Svg pointerEvents="none" accessible={false} width="100%" height="100%" style={StyleSheet.absoluteFill}
      viewBox="0 0 400 220" preserveAspectRatio="xMidYMid slice">
      <Path d={paths.park} fill={palette.park} />
      <Path d={paths.banks} fill={palette.water} />
      <Path d={paths.water} fill="none" stroke={palette.water} strokeWidth={12} strokeLinecap="round" strokeLinejoin="round" />
      <Path d={paths.street} fill="none" stroke={palette.street} strokeWidth={.85} />
      <Path d={paths.avenue} fill="none" stroke={palette.avenue} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
    <Type accessibilityRole="link" kind="caption"
      onPress={() => void Linking.openURL('https://www.openstreetmap.org/copyright').catch(() => {})}
      style={[styles.credit, { color: palette.credit }]}>© OpenStreetMap</Type>
  </>;
}

const styles = StyleSheet.create({
  credit: { position: 'absolute', right: 9, bottom: 7, fontSize: 10, zIndex: 2 },
});
