import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, StyleSheet, View, useWindowDimensions } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { useReducedMotion } from './motion';
import { PetitTram } from './PetitTram';
import { useColors } from './theme';

export function useDialSize() {
  const { width, height } = useWindowDimensions();
  return Math.round(Math.max(208, Math.min(328, width - 58, height * .38)));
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
  const radius = size * .415;
  const length = Math.PI * 2 * radius;
  const tram = Math.round(size * .236);
  const rotate = (end: number) => reduced ? `${fraction * end}deg` :
    turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${end}deg`] });
  return <View style={[styles.center, { width: size, height: size, alignSelf: 'center' }]}>
    <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
      <Circle cx={size / 2} cy={size / 2} r={radius} stroke="#FFFFFF78" fill="#FFFFFF20" strokeWidth={size * .05} />
      {fraction > 0 ? <Circle cx={size / 2} cy={size / 2} r={radius} stroke={dark ? '#92FFE0' : '#7554FD'}
        fill="none" strokeLinecap="round" strokeWidth={size * .05} strokeDasharray={[length, length]}
        strokeDashoffset={length * (1 - fraction)} rotation={-90} originX={size / 2} originY={size / 2} /> : null}
      {Array.from({ length: 12 }, (_, i) => <Circle key={i} fill="white" r={size / 63}
        cx={size / 2 + radius * Math.sin(i * Math.PI / 6)} cy={size / 2 - radius * Math.cos(i * Math.PI / 6)} />)}
    </Svg>
    <View style={[styles.center, { width: size * .56 }]}>{children}</View>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', transform: [{ rotate: rotate(360) }] }]}>
      <Animated.View style={{ top: size / 2 - radius - tram / 2, transform: [{ rotate: rotate(-360) }] }}>
        <PetitTram size={tram} tilt={-7} />
      </Animated.View>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({ center: { justifyContent: 'center', alignItems: 'center' } });
