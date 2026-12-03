import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Place } from './journey';
import type { SavedPlace } from './personal';
import { createPersonalId, deletePlace, savedPlaces, writePlace } from './personal-store';
import { nowSeconds } from './time';

const Places = createContext<{
  places: SavedPlace[] | undefined;
  error: boolean;
  reload: () => void;
  save: (label: string, place: Place, existing?: SavedPlace) => Promise<SavedPlace>;
  remove: (id: string) => Promise<void>;
} | null>(null);

export function PlacesProvider({ children }: { children: ReactNode }) {
  const [places, setPlaces] = useState<SavedPlace[]>();
  const [error, setError] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    const request = ++version.current;
    try {
      const records = await savedPlaces();
      if (request === version.current) { setPlaces(records); setError(false); }
    } catch { if (request === version.current) setError(true); }
  }, []);
  useEffect(() => { void load(); return () => { version.current++; }; }, [load]);
  return <Places.Provider value={{
    places, error, reload: () => void load(),
    save: async (label, place, existing) => {
      const id = existing?.id ?? await createPersonalId();
      const record = { lat: place.lat, lon: place.lon, name: place.name, stop: place.stop,
        id, label: label.trim(), createdAt: existing?.createdAt ?? nowSeconds() };
      await writePlace(record);
      await load();
      return record;
    },
    remove: async (id) => { await deletePlace(id); await load(); },
  }}>{children}</Places.Provider>;
}

export function usePlaces() {
  const value = useContext(Places);
  if (!value) throw new Error('Lieux enregistrés indisponibles');
  return value;
}
