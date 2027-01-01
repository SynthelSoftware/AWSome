import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { identity, type ConnectionStatus, type TelemetryStatus } from '@awsome/shared';
import { z } from 'zod';

const sendEvery = 6 * 60 * 60_000;
const sessionPause = 30 * 60_000;
const maxWaiting = 1000;

// Every event is checked against these rules before it is stored or sent. A property is a number, a
// fixed word or a short name with a strict pattern, so that free text has no place here.
const amount = z.number().int().min(0);
const version = z.string().regex(/^\d{1,4}(\.\d{1,6}){0,2}$/);
const errorCode = z.string().regex(/^[A-Za-z][A-Za-z0-9.]{1,63}$/);
const startFailure = z.enum([
  'config-invalid',
  'docker-missing',
  'docker-stopped',
  'compose-missing',
  'emulator-failed',
  'port-in-use',
  'port-denied',
  'listen-failed',
]);
export type StartFailure = z.infer<typeof startFailure>;
const installedWith = z.enum(['npm', 'pnpm', 'yarn', 'bun', 'homebrew', 'one-time', 'source']);
export type InstalledWith = z.infer<typeof installedWith>;

const common = {
  // PostHog makes no person profile, and does not look up the place of the IP address.
  $process_person_profile: z.literal(false),
  $geoip_disable: z.literal(true),
  os: z.enum(['macOS', 'Windows', 'Linux', 'other']),
  os_version: version.optional(),
  arch: z.enum(['x64', 'arm64', 'other']),
  cpu_cores: z.enum(['1-2', '3-4', '5-8', '9-16', '17+']),
  memory_gb: z.enum(['under 8', '8-15', '16-31', '32+']),
  time_zone: z
    .string()
    .regex(/^[A-Za-z0-9_+/-]{1,64}$/)
    .optional(),
  installed_with: installedWith,
  awsome_version: version,
  node_version: version,
  npm_version: version.optional(),
  docker_version: version.optional(),
  floci_version: version.optional(),
};
const operation = {
  service: z.string().regex(/^[a-z0-9-]{1,32}$/),
  operation: z.string().regex(/^[A-Z][A-Za-z0-9]{1,63}$/),
};
const rules = {
  app_started: z.strictObject({ ...common, startup_ms: amount }),
  app_updated: z.strictObject({ ...common, previous_version: version }),
  app_active: z.strictObject({
    ...common,
    sessions: amount,
    docker_state: z.enum(['running', 'unavailable']),
    emulator_state: z.enum(['connected', 'unhealthy', 'unreachable']),
  }),
  feature_used: z.strictObject({
    ...common,
    ...operation,
    count: amount,
    failed: amount,
    duration_ms: amount,
  }),
  operation_failed: z.strictObject({ ...common, ...operation, code: errorCode, count: amount }),
  start_failed: z.strictObject({ ...common, code: startFailure }),
};
type EventName = keyof typeof rules;

const counts = z.object({
  starts: z.array(amount),
  sessions: amount,
  usage: z.record(z.string(), z.object({ count: amount, failed: amount, ms: amount })),
  errors: z.record(z.string(), amount),
  failures: z.array(startFailure),
  previousVersion: version.optional(),
});
type Counts = z.infer<typeof counts>;
const noCounts = (): Counts => ({ starts: [], sessions: 0, usage: {}, errors: {}, failures: [] });

const waitingEvent = z.object({
  uuid: z.uuid(),
  event: z.string(),
  timestamp: z.string(),
  properties: z.record(z.string(), z.unknown()),
});
/** A file that says otherwise, or that is damaged, means that nothing is collected. */
const stored = z.object({
  enabled: z.literal(true),
  installationId: z.uuidv4(),
  version: z.string(),
  counts,
  waiting: z.array(waitingEvent),
});

interface Options {
  env: NodeJS.ProcessEnv;
  installedWith: InstalledWith;
  readEmulator: () => Promise<ConnectionStatus | undefined>;
  folder?: string;
  readVersion?: (command: 'docker' | 'npm') => Promise<string | undefined>;
}
export type Telemetry = ReturnType<typeof createTelemetry>;

/** Counts what is used and sends the numbers to PostHog, until the user turns it off. */
export function createTelemetry({
  env,
  installedWith,
  readEmulator,
  folder = path.join(os.homedir(), '.awsome'),
  readVersion = askVersion,
}: Options) {
  const file = path.join(folder, 'telemetry.json');
  const target = telemetryTarget(env);
  const fresh = (sessions: number) => ({
    enabled: true as const,
    installationId: randomUUID() as string,
    version: identity.version,
    counts: { ...noCounts(), sessions },
    waiting: [],
  });
  const isFirst = !existsSync(file);
  let state: z.infer<typeof stored> | undefined = target && (isFirst ? fresh(0) : load(file));
  let lastUse = 0;
  let queue = Promise.resolve();

  const write = (content: object) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(file, `${JSON.stringify(content)}\n`, { mode: 0o600 });
  };
  /** Statistics must never disturb the application. */
  // shortcut: two AWSome processes overwrite each other's unsent counts, lock the file if it matters.
  const save = () => {
    if (!state) return;
    try {
      write(state);
    } catch {
      // The counts of this run are lost.
    }
  };

  /** Nobody is counted without having been told. A computer that cannot remember is not counted. */
  const announce = () => {
    if (!state || !isFirst || existsSync(file)) return;
    try {
      write(state);
      console.log(
        `${identity.displayName} shares anonymous usage data with Synthel. To turn this off, set DO_NOT_TRACK=1.`,
      );
    } catch {
      state = undefined;
    }
  };

  async function send() {
    if (!target || !state) return;
    const current = state;
    if (hasCounts(current.counts)) {
      const [docker, npm, emulator] = await Promise.all([
        readVersion('docker'),
        readVersion('npm'),
        readEmulator(),
      ]);
      const events = describe(current.counts, { installedWith, docker, npm, emulator });
      current.counts = noCounts();
      current.waiting = [...current.waiting, ...events].slice(-maxWaiting);
    }
    // Turned off in the meantime.
    if (state !== current || !current.waiting.length) return;
    // PostHog recognizes a repeated event by its uuid, so a lost answer counts nothing twice.
    save();
    const batch = current.waiting.map((event) => ({
      ...event,
      distinct_id: current.installationId,
    }));
    if (await post(target, batch)) {
      current.waiting = [];
      if (state === current) save();
    }
  }
  const flush = () => (queue = queue.then(send).catch(() => undefined));

  return {
    status: (): TelemetryStatus => ({
      available: target !== undefined,
      enabled: state !== undefined,
      ...(state && { installationId: state.installationId }),
    }),
    setEnabled(enabled: boolean) {
      if (!target || enabled === Boolean(state)) return;
      // Turning it off forgets the ID and everything that was not sent yet.
      const next = enabled ? fresh(1) : undefined;
      write(next ?? { enabled: false });
      state = next;
      lastUse = Date.now();
      void flush();
    },
    started(ms: number) {
      announce();
      if (state) {
        state.counts.starts.push(Math.round(ms));
        if (state.version !== identity.version) {
          state.counts.previousVersion = shortVersion(state.version);
          state.version = identity.version;
        }
      }
      setTimeout(() => void flush(), 10_000).unref();
      setInterval(() => void flush(), sendEvery).unref();
    },
    failed(code: StartFailure) {
      announce();
      state?.counts.failures.push(code);
      // The program ends now. The next start sends it.
      save();
    },
    used(service: string, operation: string, ms: number, code?: string) {
      if (!state) return;
      const { counts } = state;
      if (Date.now() - lastUse > sessionPause) counts.sessions++;
      lastUse = Date.now();
      const name = `${service}/${operation}`;
      const entry = (counts.usage[name] ??= { count: 0, failed: 0, ms: 0 });
      entry.count++;
      entry.ms += Math.round(ms);
      if (!code) return;
      entry.failed++;
      const error = `${name}/${errorCode.safeParse(code).success ? code : 'Other'}`;
      counts.errors[error] = (counts.errors[error] ?? 0) + 1;
    },
    flush,
    save,
  };
}

/** Where to send to. Undefined switches everything off, whatever was chosen before. */
export function telemetryTarget(env: NodeJS.ProcessEnv): { url: URL; key: string } | undefined {
  // Automated runs say nothing about people.
  if ((env.DO_NOT_TRACK && env.DO_NOT_TRACK !== '0') || env.CI) return undefined;
  const key = env.AWSOME_POSTHOG_KEY ?? identity.posthog.key;
  const url = URL.parse('/batch/', env.AWSOME_POSTHOG_HOST ?? identity.posthog.host);
  const isLocal = url?.hostname === 'localhost' || url?.hostname === '127.0.0.1';
  const isSafe = url?.protocol === 'https:' || (url?.protocol === 'http:' && isLocal);
  return key && url && isSafe ? { url, key } : undefined;
}

function load(file: string) {
  try {
    return stored.parse(JSON.parse(readFileSync(file, 'utf8')));
  } catch {
    return undefined;
  }
}

const hasCounts = ({ starts, sessions, usage, failures }: Counts) =>
  starts.length + sessions + failures.length + Object.keys(usage).length > 0;

interface Surroundings {
  installedWith: InstalledWith;
  docker: string | undefined;
  npm: string | undefined;
  emulator: ConnectionStatus | undefined;
}
function describe(
  { starts, sessions, usage, errors, failures, previousVersion }: Counts,
  { installedWith, docker, npm, emulator }: Surroundings,
) {
  const cpus = os.cpus().length;
  const memory = os.totalmem() / 1024 ** 3;
  const systems: Partial<Record<NodeJS.Platform, string>> = {
    darwin: 'macOS',
    win32: 'Windows',
    linux: 'Linux',
  };
  const shared = {
    $process_person_profile: false,
    $geoip_disable: true,
    os: systems[process.platform] ?? 'other',
    os_version: systemVersion(process.platform, os.release()),
    arch: process.arch === 'x64' || process.arch === 'arm64' ? process.arch : 'other',
    cpu_cores:
      cpus <= 2 ? '1-2' : cpus <= 4 ? '3-4' : cpus <= 8 ? '5-8' : cpus <= 16 ? '9-16' : '17+',
    // Systems report slightly less than what is built in.
    memory_gb: memory < 7 ? 'under 8' : memory < 15 ? '8-15' : memory < 31 ? '16-31' : '32+',
    time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    installed_with: installedWith,
    awsome_version: shortVersion(identity.version),
    node_version: shortVersion(process.versions.node),
    npm_version: shortVersion(npm),
    docker_version: shortVersion(docker),
    floci_version: emulator?.state === 'connected' ? shortVersion(emulator.version) : undefined,
  };
  const timestamp = new Date().toISOString();
  const event = (name: EventName, properties: object) => {
    const checked = rules[name].safeParse({ ...shared, ...properties });
    return checked.success
      ? [{ uuid: randomUUID(), event: name, timestamp, properties: checked.data }]
      : [];
  };
  return [
    ...starts.flatMap((startup_ms) => event('app_started', { startup_ms })),
    ...(previousVersion ? event('app_updated', { previous_version: previousVersion }) : []),
    ...failures.flatMap((code) => event('start_failed', { code })),
    ...event('app_active', {
      sessions,
      docker_state: docker ? 'running' : 'unavailable',
      emulator_state: emulator?.state ?? 'unreachable',
    }),
    ...Object.entries(usage).flatMap(([name, { count, failed, ms }]) => {
      const [service, operation] = name.split('/');
      return event('feature_used', { service, operation, count, failed, duration_ms: ms });
    }),
    ...Object.entries(errors).flatMap(([name, count]) => {
      const [service, operation, code] = name.split('/');
      return event('operation_failed', { service, operation, code, count });
    }),
  ];
}

/** The version that people know, as far as the kernel tells it. */
export function systemVersion(platform: NodeJS.Platform, kernel: string): string | undefined {
  // Darwin 20 to 24 are macOS 11 to 15, and Darwin 25 is macOS 26.
  const darwin = Number.parseInt(kernel);
  if (platform === 'darwin') return String(darwin < 25 ? darwin - 9 : darwin + 1);
  // Windows 10 and 11 differ only in the third part. Elsewhere it says more than needed.
  return shortVersion(kernel, platform === 'win32' ? 3 : 2);
}

const shortVersion = (text: string | undefined, parts = 3) =>
  /^v?(\d+(?:\.\d+){0,2})/
    .exec(text ?? '')?.[1]
    ?.split('.')
    .slice(0, parts)
    .join('.');

/** Says whether the batch is done with. */
async function post({ url, key }: { url: URL; key: string }, batch: object[]): Promise<boolean> {
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: key, batch }),
      redirect: 'error',
      signal: AbortSignal.timeout(10_000),
    });
    // What PostHog refuses now, it would refuse every time. Only a busy or broken one is asked again.
    return response.status < 500 && response.status !== 429;
  } catch {
    return false;
  }
}

/** Only fixed commands come here. */
function askVersion(command: 'docker' | 'npm'): Promise<string | undefined> {
  const args = command === 'npm' ? ['--version'] : ['version', '--format', '{{.Server.Version}}'];
  // On Windows npm is a script, which only a shell can start.
  const shell = process.platform === 'win32' && command === 'npm';
  return new Promise((resolve) => {
    execFile(command, args, { timeout: 10_000, shell }, (error, stdout) =>
      resolve(error ? undefined : stdout),
    );
  });
}
