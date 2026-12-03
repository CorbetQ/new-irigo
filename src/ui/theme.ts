import { useColorScheme } from 'react-native';
import { useThemeMode } from '../data/state';

const light = {
  dark: false, bg: '#FFF8E9', surface: '#FFFFFA', sunken: '#E8DCFF', ink: '#150B24', muted: '#4D3D59',
  border: '#38204A', primary: '#6127D9', hero: '#241039', heroText: '#FFF8E9',
  lime: '#E2FF37', limeInk: '#150B24', accent: '#FF7543', alert: '#5D1A1D',
  alertBg: '#FFC5AF', live: '#07492C', liveBg: '#A8F5C2', map: '#EDE1F7',
  lavender: '#AD88FF', coral: '#FF7955', turquoise: '#53EFD0', popInk: '#150B24',
};
const dark: typeof light = {
  dark: true, bg: '#150B24', surface: '#261536', sunken: '#3B2450', ink: '#FFF8EC', muted: '#E1D2F2',
  border: '#8D60C5', primary: '#C8A6FF', hero: '#241039', heroText: '#FFF8E9',
  lime: '#E2FF37', limeInk: '#150B24', accent: '#FF7543', alert: '#FFDAD0',
  alertBg: '#622E44', live: '#D5FFD9', liveBg: '#235140', map: '#322045',
  lavender: '#AD88FF', coral: '#FF7955', turquoise: '#53EFD0', popInk: '#150B24',
};

export function useColors() {
  const scheme = useColorScheme();
  const mode = useThemeMode();
  return (mode === 'system' ? scheme === 'dark' : mode === 'dark') ? dark : light;
}

export const spacing = { xs: 6, sm: 10, md: 16, lg: 20, xl: 30 };
export const radius = { field: 16, card: 22, pill: 999 };
export const stroke = { border: 2.5, icon: 2.85, activeIcon: 3.2, route: 6, timeline: 16 };
export const displayFont = 'MaineDisplay';
export { lineColors, routeTone } from './palette';
