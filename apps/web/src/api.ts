import type { ApiErrorBody, ConnectionStatus, SystemConfig } from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';

async function getJson<T>(path: string, signal: AbortSignal): Promise<T> {
  const response = await fetch(path, { signal });
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
    throw new Error(body?.error.message ?? `The local server answered HTTP ${response.status}.`);
  }
  return (await response.json()) as T;
}

export function useSystemConfig() {
  return useQuery({
    queryKey: ['system', 'config'],
    queryFn: ({ signal }) => getJson<SystemConfig>('/api/system/config', signal),
    staleTime: Infinity,
    // Recovers by itself when the local server starts after the page.
    refetchInterval: (query) => (query.state.data ? false : 5_000),
  });
}

/** Checks quickly while disconnected and slowly while connected. Pauses in hidden tabs. */
export function useConnectionStatus() {
  return useQuery({
    queryKey: ['system', 'status'],
    queryFn: ({ signal }) => getJson<ConnectionStatus>('/api/system/status', signal),
    refetchInterval: (query) =>
      query.state.status === 'success' && query.state.data?.state === 'connected' ? 30_000 : 5_000,
  });
}
