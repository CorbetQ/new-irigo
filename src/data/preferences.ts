import { displayLineIds } from './line-five';

export type ThemeMode = 'system' | 'light' | 'dark';
export type TrafficScope = 'off' | 'favorites' | 'network' | 'custom';
export type AlightAlert = 'off' | 'vibration' | 'voice';
export type TrafficRule = { route: string; direction?: string; days: number[]; from: string; to: string };
export type Preferences = {
  theme: ThemeMode; lines: string[]; stops: string[]; traffic: TrafficScope; showSchoolLines: boolean;
  alight?: AlightAlert; trafficRules?: TrafficRule[]; widgetStop?: string;
};
export const preferencesKey = 'preferences-v1';
export const defaults: Preferences = { theme: 'system', lines: [], stops: [], traffic: 'off', showSchoolLines: true };

export function validTrafficRule(rule: unknown): rule is TrafficRule {
  if (!rule || typeof rule !== 'object') return false;
  const { route, direction, days, from, to } = rule as TrafficRule;
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  return typeof route === 'string' && route.length > 0 && route.length <= 120 &&
    (direction === undefined || typeof direction === 'string' && direction.length <= 250) &&
    Array.isArray(days) && days.length > 0 && days.length <= 7 && days.every((day) => Number.isInteger(day) && day >= 1 && day <= 7) &&
    time.test(from) && time.test(to);
}

export function readPreferences(raw: string | null): Preferences {
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw) as Partial<Preferences>;
    return {
      theme: data.theme === 'light' || data.theme === 'dark' ? data.theme : 'system',
      lines: Array.isArray(data.lines) ? displayLineIds(data.lines.filter((id) => typeof id === 'string')) : [],
      stops: Array.isArray(data.stops) ? data.stops.filter((id) => typeof id === 'string') : [],
      traffic: data.traffic === 'favorites' || data.traffic === 'network' || data.traffic === 'custom' ? data.traffic : 'off',
      showSchoolLines: data.showSchoolLines !== false,
      ...(data.alight === 'vibration' || data.alight === 'voice' || data.alight === 'off' ? { alight: data.alight } : {}),
      ...(Array.isArray(data.trafficRules) ? { trafficRules: data.trafficRules.filter(validTrafficRule).slice(0, 20) } : {}),
      ...(typeof data.widgetStop === 'string' ? { widgetStop: data.widgetStop } : {}),
    };
  } catch { return defaults; }
}
