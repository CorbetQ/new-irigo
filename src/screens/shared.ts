import { router } from 'expo-router';
import { useEffect, useState, type DependencyList } from 'react';

export function useQuery<T>(lookup: () => Promise<T> | undefined, deps: DependencyList) {
  const [value, setValue] = useState<T>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let current = true;
    setFailed(false);
    const task = lookup();
    if (task) void task.then((result) => { if (current) setValue(result); }).catch(() => { if (current) setFailed(true); });
    return () => { current = false; };
  }, deps);
  return { value, failed };
}

export const stopPage = (id: string) => router.push({ pathname: '/stop/[id]', params: { id } });
export const linePage = (id: string) => router.push({ pathname: '/line/[id]', params: { id } });
