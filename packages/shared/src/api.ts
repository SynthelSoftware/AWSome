export interface ApiError {
  code: string;
  message: string;
  requestId: string;
  retryable: boolean;
}

export interface ApiErrorBody {
  error: ApiError;
}

/** Non-secret server settings the browser may see. */
export interface SystemConfig {
  endpoint: string;
  defaultRegion: string;
}

export type ConnectionStatus =
  | { state: 'connected'; backend: string; version: string; serviceCount: number }
  | { state: 'unreachable'; code: string; message: string }
  /** Something answered, but not the way the configured backend should. */
  | { state: 'unhealthy'; message: string };
