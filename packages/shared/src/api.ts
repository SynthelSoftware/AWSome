export interface ApiError {
  code: string;
  message: string;
  requestId: string;
  retryable: boolean;
  service?: string;
  operation?: string;
}

export interface ApiErrorBody {
  error: ApiError;
}

/** Non-secret server settings the browser may see. */
export interface SystemConfig {
  endpoint: string;
  defaultRegion: string;
  maxUploadBytes: number;
}

export interface UpdateStatus {
  state: 'idle' | 'running' | 'done' | 'failed';
  /** What is happening now. */
  step?: string;
  /** What happened so far. */
  notes: string[];
  /** Why it failed. */
  problem?: string;
  /** The server is about to be replaced by the new version. */
  restarting?: boolean;
}

/** Something newer than what runs now. */
export interface AvailableUpdate {
  name: 'AWSome' | 'Floci';
  /** The new version. AWSome has none before its first release. */
  version?: string;
}

export type ConnectionStatus =
  | { state: 'connected'; backend: string; version: string; serviceCount: number }
  | { state: 'unreachable'; code: string; message: string }
  /** Something answered, but not the way the configured backend should. */
  | { state: 'unhealthy'; message: string };

export type SupportStatus = 'supported' | 'partial' | 'unsupported';

export interface OperationCapability {
  kind: 'read' | 'write';
  status: SupportStatus;
  paginated: boolean;
  /** Explains any status other than supported, and known differences from AWS. */
  note?: string;
}

export interface Capabilities {
  /** Statuses were tested against `verifiedVersion`. `runningVersion` is absent when offline. */
  backend: { name: string; verifiedVersion: string; runningVersion?: string };
  services: Record<string, Record<string, OperationCapability>>;
}

/** Carries the region chosen in the region selector. */
export const regionHeader = 'x-awsome-region';

export interface TelemetryStatus {
  /** False when DO_NOT_TRACK is set. */
  available: boolean;
  enabled: boolean;
  /** False until the user answered whether to share. Nothing is collected before that. */
  decided: boolean;
  /** Random, and only there while enabled. */
  installationId?: string;
}
