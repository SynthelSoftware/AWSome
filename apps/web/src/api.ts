import {
  regionHeader,
  type ApiError,
  type ApiErrorBody,
  type Capabilities,
  type ConnectionStatus,
  type SystemConfig,
  type AvailableUpdate,
  type TelemetryStatus,
  type UpdateStatus,
} from '@awsome/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

/** A failed call. `details` is absent when the local server itself gave no proper answer. */
export class ApiFailure extends Error {
  readonly details: ApiError | undefined;
  constructor(message: string, details?: ApiError) {
    super(message);
    this.details = details;
  }
}

async function requestJson<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as ApiErrorBody | undefined;
    throw new ApiFailure(
      body?.error.message ?? `The local server answered HTTP ${response.status}.`,
      body?.error,
    );
  }
  return (await response.json()) as T;
}

const getJson = <T>(path: string, signal: AbortSignal) => requestJson<T>(path, { signal });

/** Runs one registered AWS operation in a region. */
export function callAws<T>(
  service: string,
  operation: string,
  region: string,
  input: object,
  signal?: AbortSignal,
): Promise<T> {
  return requestJson<T>(`/api/${service}/${operation}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [regionHeader]: region },
    body: JSON.stringify(input),
    ...(signal && { signal }),
  });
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

export const startUpdate = () =>
  requestJson<UpdateStatus>('/api/system/update', { method: 'POST' });
export const readUpdate = (signal: AbortSignal) =>
  getJson<UpdateStatus>('/api/system/update', signal);

const telemetryKey = ['system', 'telemetry'];
export function useTelemetry() {
  return useQuery({
    queryKey: telemetryKey,
    queryFn: ({ signal }) => getJson<TelemetryStatus>('/api/system/telemetry', signal),
  });
}
const setTelemetry = (enabled: boolean) =>
  requestJson<TelemetryStatus>('/api/system/telemetry', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ enabled }),
  });

export function useSetTelemetry() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setTelemetry,
    onSuccess: (status) => queryClient.setQueryData(telemetryKey, status),
  });
}

/** Empty when everything is the newest. The server itself asks at most once an hour. */
export function useAvailableUpdates() {
  return useQuery({
    queryKey: ['system', 'updates'],
    queryFn: ({ signal }) => getJson<AvailableUpdate[]>('/api/system/updates', signal),
    refetchInterval: 60 * 60_000,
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

/** Why the emulator cannot run an operation, or undefined when it can. */
export function useUnsupportedReason(
  service: string,
  operation: string | undefined,
): string | undefined {
  const { data } = useQuery({
    queryKey: ['system', 'capabilities'],
    queryFn: ({ signal }) => getJson<Capabilities>('/api/system/capabilities', signal),
    staleTime: Infinity,
  });
  if (operation === undefined) return undefined;
  const capability = data?.services[service]?.[operation];
  if (!data || (capability && capability.status !== 'unsupported')) return undefined;
  return capability?.note ?? 'The emulator does not support this operation.';
}
