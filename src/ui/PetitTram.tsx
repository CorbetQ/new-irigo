import { useCallback, useId, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import { Animated, AppState, StyleSheet, View } from 'react-native';
import Svg, { Circle, Defs, Ellipse, LinearGradient, Path, Stop } from 'react-native-svg';
import { useReducedMotion } from './motion';

function Carriage({ size }: { size: number }) {
  const id = useId().replace(/\W/g, '');
  return <Svg width={size} height={size} viewBox="0 0 120 120">
    <Defs>
      <LinearGradient id={id + 'shell'} x1="30%" y1="0%" x2="65%" y2="100%">
        <Stop offset="0" stopColor="#FFFFFF" /><Stop offset=".6" stopColor="#F4F7FF" /><Stop offset="1" stopColor="#C2C5FF" />
      </LinearGradient>
      <LinearGradient id={id + 'glass'} x1="0%" y1="10%" x2="60%" y2="90%">
        <Stop offset="0" stopColor="#6D62BC" /><Stop offset=".55" stopColor="#393575" /><Stop offset="1" stopColor="#241A55" />
      </LinearGradient>
    </Defs>
    <Ellipse cx="60" cy="111" rx="35" ry="5" fill="#5843AC" opacity={0.19} />
    <Path d="M58 25 46 15 67 6M48 6H74" fill="none" stroke="#48388C" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
    <Path d="M29 96V105Q30 113 43 112H77Q90 113 91 105V96Z" fill="#453782" />
    <Path d="M18 45Q20 21 41 20Q60 18 79 20Q100 21 102 45L107 85Q109 104 90 106Q60 111 30 106Q11 104 13 85Z"
      fill={`url(#${id}shell)`} stroke="#FAF9FF" strokeWidth="3" />
    <Path d="M21 45Q23 27 40 27Q60 25 80 27Q97 27 99 45L101 61Q102 75 82 82L66 88Q60 90 54 88L38 82Q18 75 19 61Z"
      fill={`url(#${id}glass)`} />
    <Path d="M27 48Q28 34 41 34H74" fill="none" stroke="#B5C9FF" opacity=".55" strokeWidth="4" strokeLinecap="round" />
    <Path d="M54 66Q60 74 66 66" fill="none" stroke="#FFFBFF" strokeWidth="3.7" strokeLinecap="round" />
    <Ellipse cx="32" cy="67" rx="6" ry="3.6" fill="#FF97C6" />
    <Ellipse cx="88" cy="67" rx="6" ry="3.6" fill="#FF97C6" />
    <Path d="M23 82 33 86M97 82 87 86" stroke="#FFBA4C" strokeWidth="7" strokeLinecap="round" />
    <Path d="M23 81 32 84M97 81 88 84" stroke="#FFF9AA" strokeWidth="4" strokeLinecap="round" />
    <Path d="M16 88Q60 106 104 88" stroke="#FF678E" strokeWidth="4.3" fill="none" />
    <Path d="M17 92Q60 110 103 92" stroke="#FFBC45" strokeWidth="4.3" fill="none" />
    <Path d="M19 97Q60 113 101 97" stroke="#55DDC3" strokeWidth="4.3" fill="none" />
    <Path d="M24 102Q60 115 96 102" stroke="#8675FE" strokeWidth="3.5" fill="none" />
    <Path d="M105 4Q106 16 117 17Q106 18 105 30Q104 18 93 17Q104 16 105 4" fill="#FFDE6B" stroke="white" strokeWidth="2" />
    <Path d="M12 29Q13 37 21 38Q13 39 12 47Q11 39 3 38Q11 37 12 29" fill="white" />
  </Svg>;
}

function Eyes({ size }: { size: number }) {
  return <Svg width={size} height={size} viewBox="0 0 120 120">
    {[42, 78].map(x => <Ellipse key={x} cx={x} cy={58} rx={5.5} ry={8} fill="#FDFBFF" />)}
    {[44, 80].map(x => <Circle key={x} cx={x} cy={55} r={2.2} fill="#C5DCFF" />)}
  </Svg>;
}

// Only transforms are animated. No per-frame SVG updates or JS timers.
export function PetitTram({ size, tilt = 0 }: { size: number; tilt?: number }) {
  const reduced = useReducedMotion();
  const phase = useRef(new Animated.Value(0)).current;
  useFocusEffect(useCallback(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(phase, {
      toValue: 1, duration: 5400, useNativeDriver: true, isInteraction: false,
    }));
    const sync = () => {
      loop.stop();
      loop.reset();
      if (AppState.currentState === 'active') loop.start();
    };
    sync();
    const listener = AppState.addEventListener('change', sync);
    return () => { listener.remove(); loop.stop(); phase.setValue(0); };
  }, [phase, reduced]));
  const lift = phase.interpolate({ inputRange: [0, .28, .55, .8, 1], outputRange: [0, -size * .04, 0, -size * .025, 0] });
  const blink = phase.interpolate({ inputRange: [0, .34, .37, .39, .42, 1], outputRange: [1, 1, .12, .12, 1, 1] });
  const nod = phase.interpolate({ inputRange: [0, .35, .73, 1], outputRange: ['0deg', '3deg', '-2deg', '0deg'] });
  return <View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"
    style={{ width: size, height: size, transform: [{ rotate: `${tilt}deg` }] }}>
    <Animated.View style={!reduced && { transform: [{ translateY: lift }, { rotate: nod }] }}>
      <Carriage size={size} />
      <Animated.View style={[StyleSheet.absoluteFill, !reduced && { transform: [{ scaleY: blink }] }]}>
        <Eyes size={size} />
      </Animated.View>
    </Animated.View>
  </View>;
}
