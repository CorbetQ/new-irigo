const defaultRoute = '6E40F4';
const darkText = '#150B24';
const lightText = '#FFFAEF';
type RGB = [number, number, number];

const channels = (hex: string): RGB => [
  Number.parseInt(hex.slice(0, 2), 16), Number.parseInt(hex.slice(2, 4), 16), Number.parseInt(hex.slice(4, 6), 16),
];
const hexColor = (rgb: number[]) => `#${rgb.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('')}`;
const mix = (from: RGB, to: RGB, amount: number) => hexColor(from.map((value, i) => value + (to[i] - value) * amount));
const routeHex = (value?: string | null) => value && /^[A-Fa-f0-9]{6}$/.test(value) ? value : defaultRoute;

function luminance(hex: string) {
  const rgb = channels(hex.slice(1)).map((value) => value / 255)
    .map((value) => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
}

export function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (values[0] + .05) / (values[1] + .05);
}

function inkOn(background: string, light: string, dark: string) {
  return contrast(background, dark) >= contrast(background, light) ? dark : light;
}

export function badgeColors(name: string, value?: string | null, preferredText?: string | null, compact = false) {
  const backgroundColor = `#${name === 'A' ? 'E40327' : routeHex(value)}`;
  const whiteOrBlack = inkOn(backgroundColor, '#FFFFFF', '#000000');
  const preferred = preferredText && /^[A-Fa-f0-9]{6}$/.test(preferredText) ? `#${preferredText}` : '#FFFFFF';
  return { backgroundColor, color: contrast(backgroundColor, preferred) >= (compact ? 4.5 : 3) ? preferred : whiteOrBlack };
}

export function routeTone(value?: string | null, dark = false) {
  const raw = channels(routeHex(value));
  const max = Math.max(...raw);
  const min = Math.min(...raw);
  const vivid = (max - min >= 18 ? raw.map((channel) => 57 + 198 * (channel - min) / (max - min)) : channels(defaultRoute)) as RGB;
  const fill = hexColor(vivid);
  // Pure white and black keep the text above AA even for a line colour near mid-grey.
  const ink = inkOn(fill, '#FFFFFF', '#000000');
  return {
    fill, ink,
    soft: dark ? mix(vivid, channels(darkText.slice(1)), .77) : mix(vivid, channels(lightText.slice(1)), .78),
    rail: dark ? fill : mix(vivid, channels(darkText.slice(1)), .26),
  };
}
