import { useColorScheme } from 'react-native';
import { useThemeMode } from '../data/state';

const light = {
  dark: false, bg: '#F7F5FF', surface: '#FFFFFF', sunken: '#EBE6FB', ink: '#27204E', muted: '#4D4267',
  border: '#DED9EE', primary: '#4735BA', hero: '#241039',
  action: '#5038ED', actionInk: '#FFFFFF', lime: '#DDFF49', limeInk: '#150B24', accent: '#FF7543', alert: '#5D1A1D',
  alertBg: '#FFC5AF', live: '#07492C', liveBg: '#A8F5C2', map: '#EDE1F7',
  lavender: '#BBA2FF', coral: '#FF816B', turquoise: '#56EAD0', popInk: '#150B24',
};
const dark: typeof light = {
  dark: true, bg: '#110F1F', surface: '#201D34', sunken: '#302B49', ink: '#FFFCF6', muted: '#D9D4F5',
  border: '#413B5B', primary: '#DDD4FF', hero: '#241039',
  action: '#AFACFF', actionInk: '#191031', lime: '#DDFF49', limeInk: '#150B24', accent: '#FF7543', alert: '#FFDAD0',
  alertBg: '#622E44', live: '#D5FFD9', liveBg: '#235140', map: '#322045',
  lavender: '#BBA2FF', coral: '#FF816B', turquoise: '#56EAD0', popInk: '#150B24',
};

export function useColors() {
  const scheme = useColorScheme();
  const mode = useThemeMode();
  return (mode === 'system' ? scheme === 'dark' : mode === 'dark') ? dark : light;
}

export const spacing = { xs: 6, sm: 10, md: 16, lg: 20, xl: 30 };
export const radius = { field: 24, card: 27, pill: 999 };
export const stroke = { border: 1, icon: 2.5, activeIcon: 3, route: 6, timeline: 16 };
export const displayFont = 'MaineDisplay';
export { routeTone } from './palette';
