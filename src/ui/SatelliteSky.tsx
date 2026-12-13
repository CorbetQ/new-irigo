import { useId } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { useColors } from './theme';

export function SatelliteSky() {
  const { dark } = useColors();
  const id = useId().replace(/\W/g, '');
  return <View style={StyleSheet.absoluteFill} pointerEvents="none" accessible={false}>
    <Svg width="100%" height="100%" viewBox="0 0 390 800" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={id + 'sky'} x2="38%" y2="100%">
          <Stop offset="0" stopColor={dark ? '#191630' : '#ECE8FF'} />
          <Stop offset=".54" stopColor={dark ? '#30245C' : '#C1BAFF'} />
          <Stop offset="1" stopColor={dark ? '#19152A' : '#FCE4FA'} />
        </LinearGradient>
        {[dark ? '#6A3F7D' : '#FFCFBE', dark ? '#254A75' : '#95ECF7'].map((color, i) =>
          <RadialGradient key={i} id={id + i} cx={i ? '7%' : '95%'} cy={i ? '41%' : '13%'} rx="65%" ry="37%">
            <Stop offset="0" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>)}
      </Defs>
      {['sky', '0', '1'].map(key => <Rect key={key} width="390" height="800" fill={`url(#${id}${key})`} />)}
      {Array.from({ length: 28 }, (_, i) => <Path key={i}
        d="M0 -7Q1 -1 6 0Q1 1 0 7Q-1 1 -6 0Q-1 -1 0 -7"
        transform={`translate(${(233 * i + 143) % 387} ${(147 * i + 21) % 790}) scale(${.3 + i % 5 / 7})`}
        fill={i % 4 ? '#FFFFFF' : '#FFEC94'} opacity={dark ? .45 : .8} />)}
    </Svg>
  </View>;
}
