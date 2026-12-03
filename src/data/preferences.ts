export type ThemeMode = 'system' | 'light' | 'dark';
export type TrafficScope = 'off' | 'favorites' | 'network';
export type Preferences = { theme: ThemeMode; lines: string[]; stops: string[]; traffic: TrafficScope };
export const preferencesKey = 'preferences-v1';
export const defaults: Preferences = { theme: 'system', lines: [], stops: [], traffic: 'off' };

export function readPreferences(raw: string | null): Preferences {
  if (!raw) return defaults;
  try {
    const data = JSON.parse(raw) as Partial<Preferences>;
    return {
      theme: data.theme === 'light' || data.theme === 'dark' ? data.theme : 'system',
      lines: Array.isArray(data.lines) ? data.lines.filter((id) => typeof id === 'string') : [],
      stops: Array.isArray(data.stops) ? data.stops.filter((id) => typeof id === 'string') : [],
      traffic: data.traffic === 'favorites' || data.traffic === 'network' ? data.traffic : 'off',
    };
  } catch { return defaults; }
}
