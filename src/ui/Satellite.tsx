import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useReducedMotion } from './motion';
import { dockHeight } from './TabDock';
import { PetitTram } from './PetitTram';
import { useColors } from './theme';

export function useDialSize() {
  const { width, height } = useWindowDimensions();
  const { top, bottom, left, right } = useSafeAreaInsets();
  // Hauteur des commandes, du récapitulatif et de la marge au-dessus de la barre.
  const available = height - top - dockHeight(bottom);
  const controls = Math.min(350, Math.max(307, available - 300));
  return Math.round(Math.max(208, Math.min(330, width - left - right - 60, available - controls)));
}

export function Satellite({ progress, children, size }: { progress: number; children: ReactNode; size: number }) {
  const { dark } = useColors();
  const reduced = useReducedMotion();
  const fraction = Math.min(1, Math.max(progress, 0));
  const turn = useRef(new Animated.Value(fraction)).current;
  useEffect(() => {
    if (reduced) { turn.setValue(fraction); return; }
    const slide = Animated.timing(turn, { toValue: fraction, duration: 540, useNativeDriver: true, isInteraction: false });
    slide.start();
    return () => slide.stop();
  }, [fraction, reduced, turn]);
  const id = 'ray' + useId().replace(/\W/g, '');
  const radius = size * 141 / 330;
  const center = size / 2;
  const angle = 2 * Math.PI * Math.min(fraction, .99999);
  const x = center + radius * Math.sin(angle);
  const y = center - radius * Math.cos(angle);
  const tram = Math.round(size * 89 / 330);
  const rotate = (end: number) => reduced ? `${fraction * end}deg` :
    turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${end}deg`] });
  return <View style={[styles.center, { width: size, height: size, alignSelf: 'center' }]}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Defs>
        <LinearGradient id={id} gradientUnits="userSpaceOnUse" x1={Math.min(center, x, fraction > .75 ? center - radius : center)}
          x2={fraction >= .25 ? center + radius : Math.max(center + 1, x)} y1={0} y2={0}>
          <Stop offset="0" stopColor={dark ? '#29F9EE' : '#6350FF'} />
          <Stop offset=".5" stopColor={dark ? '#9471FF' : '#AF64D9'} />
          <Stop offset="1" stopColor={dark ? '#FF50B6' : '#FA77B3'} />
        </LinearGradient>
      </Defs>
      <Circle cx={center} cy={center} r={radius} stroke={dark ? '#B7BBFF85' : '#FFFFFF99'} fill={dark ? '#0E0A3C58' : '#FFFFFF38'} strokeWidth={size * 16 / 330} />
      {fraction > 0 ? <Path d={`M${center} ${center - radius} A${radius} ${radius} 0 ${fraction > .5 ? 1 : 0} 1 ${x} ${y}`}
        stroke={`url(#${id})`} fill="none" strokeLinecap="round" strokeWidth={size * 16 / 330} /> : null}
      {Array.from({ length: 12 }, (_, i) => <Circle key={i} fill="white" r={size * 5.6 / 330}
        cx={size / 2 + radius * Math.sin(i * Math.PI / 6)} cy={size / 2 - radius * Math.cos(i * Math.PI / 6)} />)}
    </Svg>
    <View style={[styles.center, { width: size * .58 }]}>{children}</View>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', transform: [{ rotate: rotate(360) }] }]}>
      <Animated.View style={{ top: size / 2 - radius - tram / 2, transform: [{ rotate: rotate(-360) }] }}>
        <PetitTram size={tram} tilt={fraction > .5 ? -12 : 9} />
      </Animated.View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({ center: { justifyContent: 'center', alignItems: 'center' } });
