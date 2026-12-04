import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import { routes, type Point, type Reader, type Route } from './network';
import { fetchFeed, getNotices, type Feed, type LiveData } from './realtime';
import { loadLocal, retrieveTransit, Storage, type LocalNetwork } from './storage';
import { compactDate, nowSeconds, parisDate } from './time';
import { defaults, preferencesKey, readPreferences, type AlightAlert, type Preferences, type ThemeMode, type TrafficRule, type TrafficScope } from './preferences';
import { sendTrafficAlerts, setTrafficRefresh } from './notifications';
import { updateTripReminders } from './trip-reminders';
import { departureWidget, emptyWidget } from './widget-departures';
import { publishDepartures } from './native-widget';

type PositionState = 'idle' | 'busy' | 'denied' | 'error' | 'ready';
const lastStaticCheck = 'static-check-v1';
const cachedAlerts = 'cached-alerts-v1';
const kinds = ['trip', 'alert', 'vehicle'] as const;

function useDataState() {
  const [network, setNetwork] = useState<LocalNetwork>();
  const networkRef = useRef<LocalNetwork>(undefined);
  const [walking, setWalking] = useState<Reader>();
  const [lines, setLines] = useState<Route[]>([]);
  const [live, setLive] = useState<LiveData>({});
  const [now, setNow] = useState(nowSeconds);
  const [loadError, setLoadError] = useState(false);
  const [active, setActive] = useState(0);
  const [prefs, setPrefs] = useState<Preferences>(defaults);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [position, setPosition] = useState<Point>();
  const [positionState, setPositionState] = useState<PositionState>('idle');
  const [refreshing, setRefreshing] = useState(false);
  const realtimeRequest = useRef<AbortController | null>(null);
  const staticRequest = useRef<AbortController | null>(null);
  const savingPrefs = useRef<Promise<void>>(Promise.resolve());

  const refresh = useCallback(async () => {
    if (realtimeRequest.current || AppState.currentState === 'background') return;
    const controller = new AbortController();
    realtimeRequest.current = controller;
    setRefreshing(true);
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      await Promise.allSettled(kinds.map(async (kind) => {
        const feed = await fetchFeed(kind, controller.signal);
        if (!controller.signal.aborted) {
          setLive((previous) => ({ ...previous, [kind]: feed }));
          if (kind === 'alert') await Storage.setItem(cachedAlerts, JSON.stringify(feed));
        }
      }));
    } finally {
      clearTimeout(timer);
      if (realtimeRequest.current === controller) realtimeRequest.current = null;
      setRefreshing(false);
    }
  }, []);

  const checkStatic = useCallback(async (force = false) => {
    const current = networkRef.current;
    if (!current || staticRequest.current) return;
    const controller = new AbortController();
    staticRequest.current = controller;
    const today = compactDate(parisDate(nowSeconds()));
    try {
      if (!force && await Storage.getItem(lastStaticCheck) === today) return;
      const timer = setTimeout(() => controller.abort(), 50_000);
      try {
        const candidate = await retrieveTransit(current, controller.signal);
        if (candidate) {
          const updatedLines = await routes(candidate.reader);
          networkRef.current = candidate;
          setNetwork(candidate);
          setLines(updatedLines);
        }
        if (!controller.signal.aborted) await Storage.setItem(lastStaticCheck, today);
      } finally { clearTimeout(timer); }
    } catch {
      // The local timetable stays available and will be tried again on resume.
    } finally { staticRequest.current = null; }
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(false);
    async function init() {
      const [saved, alert] = await Promise.all([Storage.getItem(preferencesKey), Storage.getItem(cachedAlerts)]);
      if (cancelled) return;
      setPrefs(readPreferences(saved));
      setPreferencesLoaded(true);
      if (alert) {
        try {
          const restored = JSON.parse(alert) as Feed;
          setLive((previous) => previous.alert ? previous : { ...previous, alert: restored });
        } catch { /* An incomplete cache is ignored. */ }
      }
      const { transit, footsteps } = await loadLocal();
      const available = await routes(transit.reader);
      if (cancelled) return;
      networkRef.current = transit;
      setNetwork(transit);
      setWalking(footsteps);
      setLines(available);
      void checkStatic();
    }
    void init().catch(() => { if (!cancelled) setLoadError(true); });
    return () => { cancelled = true; };
  }, [active, checkStatic]);

  useEffect(() => {
    const tick = setInterval(() => setNow(nowSeconds()), 10_000);
    const poll = setInterval(() => void refresh(), 30_000);
    const listener = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        setNow(nowSeconds());
        void refresh();
        void checkStatic();
      }
    });
    void refresh();
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      listener.remove();
      realtimeRequest.current?.abort();
      staticRequest.current?.abort();
    };
  }, [checkStatic, refresh]);

  useEffect(() => {
    if (preferencesLoaded) savingPrefs.current = savingPrefs.current.then(() => Storage.setItem(preferencesKey, JSON.stringify(prefs))).catch(() => {});
  }, [prefs, preferencesLoaded]);

  useEffect(() => {
    if (preferencesLoaded) void setTrafficRefresh(prefs.traffic !== 'off' || !!prefs.widgetStop).catch(() => {});
  }, [preferencesLoaded, prefs.traffic, prefs.widgetStop]);

  useEffect(() => { void updateTripReminders(live.trip, nowSeconds()).catch(() => {}); }, [live.trip]);

  useEffect(() => {
    if (!preferencesLoaded || Platform.OS === 'web' || !network) return;
    let active = true;
    const now = nowSeconds();
    const data = prefs.widgetStop ? departureWidget(network, prefs.widgetStop, live.trip, now) : Promise.resolve(emptyWidget);
    void data.then((widget) => { if (active) return publishDepartures(widget, now); }).catch(() => {});
    return () => { active = false; };
  }, [preferencesLoaded, network, prefs.widgetStop, prefs.widgetStop ? live.trip : undefined]);

  useEffect(() => {
    if (preferencesLoaded && prefs.traffic !== 'off') {
      void savingPrefs.current.then(() => sendTrafficAlerts(live.alert, prefs)).catch(() => {});
    }
  }, [live.alert, preferencesLoaded, prefs]);

  async function locate(next?: (point: Point) => void) {
    if (positionState === 'busy') return;
    setPositionState('busy');
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) {
        setPositionState('denied');
        return;
      }
      const existing = await Location.getLastKnownPositionAsync({ maxAge: 60_000, requiredAccuracy: 200 });
      const attempt = existing ?? await Promise.race([
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 9000)),
      ]);
      if (!attempt) { setPositionState('error'); return; }
      const point = { lat: attempt.coords.latitude, lon: attempt.coords.longitude };
      setPosition(point);
      setPositionState('ready');
      next?.(point);
    } catch { setPositionState('error'); }
  }

  const lineById = useMemo(() => new Map(lines.map((line) => [line.id, line])), [lines]);
  const notices = useMemo(() => getNotices(live.alert), [live.alert]);
  return {
    network, walking, lines, lineById,
    loadError, retryLoad: () => setActive((value) => value + 1),
    now, live, notices, prefs, position, positionState, locate, refresh, refreshing, checkStatic,
    setTheme: (theme: ThemeMode) => setPrefs((old) => ({ ...old, theme })),
    setShowSchoolLines: (showSchoolLines: boolean) => setPrefs((old) => ({ ...old, showSchoolLines })),
    setTraffic: (traffic: TrafficScope) => setPrefs((old) => ({ ...old, traffic })),
    setAlight: (alight: AlightAlert) => setPrefs((old) => ({ ...old, alight })),
    setTrafficRules: (trafficRules: TrafficRule[]) => setPrefs((old) => ({ ...old, trafficRules })),
    setWidgetStop: (widgetStop?: string) => setPrefs((old) => ({ ...old, widgetStop })),
    toggle: (type: 'lines' | 'stops', id: string) => setPrefs((old) => ({
      ...old, [type]: old[type].includes(id) ? old[type].filter((value) => value !== id) : [...old[type], id],
    })),
  };
}

const Data = createContext<ReturnType<typeof useDataState> | null>(null);
const ThemeModeContext = createContext<ThemeMode>('system');
export const useThemeMode = () => useContext(ThemeModeContext);
export function TransitProvider({ children }: { children: ReactNode }) {
  const data = useDataState();
  return <ThemeModeContext.Provider value={data.prefs.theme}>
    <Data.Provider value={data}>{children}</Data.Provider>
  </ThemeModeContext.Provider>;
}
export function useTransit() {
  const state = useContext(Data);
  if (!state) throw new Error('Données réseau indisponibles');
  return state;
}
