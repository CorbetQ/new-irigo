import { useColorScheme } from 'react-native';
import { useThemeMode } from '../data/state';

const light = {
  dark: false, bg: '#F6F1FB', surface: '#FFFFFF', sunken: '#EDE4F8', ink: '#241735', muted: '#605170',
  border: '#CEBDDF', primary: '#6633AB', hero: '#2D1852', heroText: '#FFF8FF',
  lime: '#E4FA73', limeInk: '#261536', accent: '#FF9A7B', alert: '#8F351F',
  alertBg: '#FFE6DC', live: '#285832', liveBg: '#E5F4D6', map: '#E8E2ED',
  lavender: '#D6B6FF', coral: '#FFA88E', popInk: '#28153A',
};
const dark: typeof light = {
  dark: true, bg: '#191026', surface: '#281B39', sunken: '#38264C', ink: '#FFF8FF', muted: '#D6C6E4',
  border: '#674D7C', primary: '#DCB8FF', hero: '#3C2065', heroText: '#FFF8FF',
  lime: '#E4FA73', limeInk: '#261536', accent: '#FF9A7B', alert: '#FFD4C8',
  alertBg: '#5D2F32', live: '#D1F3AE', liveBg: '#33472D', map: '#352A41',
  lavender: '#C8A3F5', coral: '#FFA88E', popInk: '#28153A',
};

export function useColors() {
  const scheme = useColorScheme();
  const mode = useThemeMode();
  return (mode === 'system' ? scheme === 'dark' : mode === 'dark') ? dark : light;
}

export const spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 };
export const radius = { field: 16, card: 22, pill: 999 };
export const stroke = { border: 2, icon: 2.6, activeIcon: 3, route: 6, timeline: 16 };

export function lineColors(color?: string | null) {
  const hex = color && /^[A-Fa-f0-9]{6}$/.test(color) ? color : '6633AB';
  const rgb = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  return { backgroundColor: `#${hex}`, color: luminance > .179 ? '#000000' : '#FFFFFF' };
}
