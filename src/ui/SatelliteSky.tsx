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
        <LinearGradient id={id + 'sky'} gradientUnits="userSpaceOnUse" x1={-27} y1={15} x2={417} y2={785}>
          <Stop offset="0" stopColor={dark ? '#151040' : '#EDE8FF'} />
          <Stop offset=".52" stopColor={dark ? '#342099' : '#B9AEFF'} />
          <Stop offset=".82" stopColor={dark ? '#451774' : '#FFDCEF'} />
          <Stop offset="1" stopColor={dark ? '#101339' : '#F6EBFF'} />
        </LinearGradient>
        {[dark ? '#B61978' : '#FFCAB9', dark ? '#0069AC' : '#8FE6FB'].map((color, i) =>
          <RadialGradient key={i} id={id + i} cx={i ? '8%' : '87%'} cy={i ? '41%' : '14%'} rx={i ? "52%" : "45%"} ry={i ? "34%" : "44%"}>
            <Stop offset="0" stopColor={color} /><Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>)}
      </Defs>
      {['sky', '1', '0'].map(key => <Rect key={key} width="390" height="800" fill={`url(#${id}${key})`} />)}
      {dark && <Rect width="390" height="800" fill="#060A3417" />}
      {Array.from({ length: 42 }, (_, i) => <Path key={i}
        d="M0 -7Q1 -1 6 0Q1 1 0 7Q-1 1 -6 0Q-1 -1 0 -7"
        transform={`translate(${(233 * i + 143) % 387} ${(147 * i + 21) % 790}) scale(${.3 + i % 5 / 7})`}
        fill={i % 4 ? '#FFFFFF' : '#FFEC94'} opacity={dark ? .78 : .8} />)}
    </Svg>
  </View>;
}
