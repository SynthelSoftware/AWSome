import { applyMode, Mode } from '@cloudscape-design/global-styles';
import { isRegion } from '@awsome/shared';
import { useEffect, useSyncExternalStore } from 'react';
import { useSystemConfig } from './api.ts';

export type Theme = 'system' | 'light' | 'dark';

const listeners = new Set<() => void>();
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');

function subscribe(listener: () => void) {
  listeners.add(listener);
  // Keeps other open tabs in step.
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/** Longer names would push the top navigation apart. */
export const maxName = 30;

export function usePreference(key: string) {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(key));
  const setValue = (next: string) => {
    localStorage.setItem(key, next);
    listeners.forEach((listener) => listener());
  };
  return [value, setValue] as const;
}

function useServiceIds(key: string) {
  const [stored, setStored] = usePreference(key);
  const ids = stored ? stored.split(',') : [];
  return [ids, (next: string[]) => setStored(next.join(','))] as const;
}

export function useFavorites() {
  const [ids, setIds] = useServiceIds('favorites');
  const toggle = (id: string) =>
    setIds(ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]);
  return [ids, toggle] as const;
}

/** Most recent first. */
export function useRecentServices() {
  const [ids, setIds] = useServiceIds('recent');
  const visit = (id: string) => {
    if (ids[0] !== id) setIds([id, ...ids.filter((other) => other !== id)].slice(0, 8));
  };
  return [ids, visit] as const;
}

/** The chosen region, or the server's AWS_REGION until the user chooses one. */
export function useRegion() {
  const [stored, setRegion] = usePreference('region');
  const config = useSystemConfig();
  return [isRegion(stored) ? stored : config.data?.defaultRegion, setRegion] as const;
}

export function useTheme() {
  const [stored, setStored] = usePreference('theme');
  const theme: Theme = stored === 'light' || stored === 'dark' ? stored : 'system';
  const systemDark = useSyncExternalStore(
    (listener) => {
      darkQuery.addEventListener('change', listener);
      return () => darkQuery.removeEventListener('change', listener);
    },
    () => darkQuery.matches,
  );
  const isDark = theme === 'dark' || (theme === 'system' && systemDark);
  useEffect(() => applyMode(isDark ? Mode.Dark : Mode.Light), [isDark]);
  return { theme, isDark, setTheme: setStored as (theme: Theme) => void };
}
