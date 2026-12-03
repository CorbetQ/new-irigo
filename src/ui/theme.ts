import { useColorScheme } from 'react-native';
import { useThemeMode } from '../data/state';

const light = {
  dark: false, bg: '#F3F6EF', surface: '#FFFFFF', sunken: '#E8EEE3', ink: '#14283A', muted: '#4E6158',
  border: '#DCE6DA', primary: '#17634B', hero: '#132F3C', heroText: '#F6F9ED',
  lime: '#CBF17D', limeInk: '#193323', accent: '#FFBA75', alert: '#923811',
  alertBg: '#FDE9D7', live: '#146047', liveBg: '#E0F1DD', map: '#E1EADF',
};
const dark: typeof light = {
  dark: true, bg: '#101B17', surface: '#1A2923', sunken: '#22372C', ink: '#F4FAF1', muted: '#BCD0C2',
  border: '#354B40', primary: '#9ADBBF', hero: '#17404A', heroText: '#F6F9ED',
  lime: '#CBF17D', limeInk: '#193323', accent: '#FFBA75', alert: '#FFD4AE',
  alertBg: '#513522', live: '#B1E4BA', liveBg: '#294632', map: '#26392F',
};

export function useColors() {
  const scheme = useColorScheme();
  const mode = useThemeMode();
  return (mode === 'system' ? scheme === 'dark' : mode === 'dark') ? dark : light;
}

export const spacing = { xs: 6, sm: 10, md: 16, lg: 22, xl: 30 };
export const radius = { field: 16, card: 22, pill: 999 };

export function lineColors(color?: string | null) {
  const hex = color && /^[A-Fa-f0-9]{6}$/.test(color) ? color : '17634B';
  const rgb = [0, 2, 4].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  const luminance = rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  return { backgroundColor: `#${hex}`, color: luminance > .179 ? '#000000' : '#FFFFFF' };
}
