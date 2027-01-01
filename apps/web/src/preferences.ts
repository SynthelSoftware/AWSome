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

function usePreference(key: string) {
  const value = useSyncExternalStore(subscribe, () => localStorage.getItem(key));
  const setValue = (next: string) => {
    localStorage.setItem(key, next);
    listeners.forEach((listener) => listener());
  };
  return [value, setValue] as const;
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
