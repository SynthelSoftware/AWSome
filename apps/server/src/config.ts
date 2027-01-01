import { parseArgs } from 'node:util';
import { identity, isRegion, regions } from '@awsome/shared';
import { z } from 'zod';
import { EndpointError, trustEndpoint, type TrustedEndpoint } from './endpoint.ts';

export interface Config {
  port: number;
  region: string;
  endpoint: TrustedEndpoint;
  maxUploadBytes: number;
  credentials: { accessKeyId: string; secretAccessKey: string };
  warnings: string[];
}

export class ConfigError extends Error {}

export const usage = `${identity.displayName}: ${identity.tagline}

Options:
  --port <number>          Port to listen on (PORT, default 3000)
  --endpoint <url>         Emulator URL (AWS_ENDPOINT_URL, default http://localhost:4566)
  --allow-endpoint <host>  Trust a non-loopback emulator host. Repeat for several hosts.
  --max-upload-bytes <n>   Largest file to upload (MAX_UPLOAD_BYTES, default 5368709120, 5 GiB)
  --help                   Show this help

Flags win over environment variables, which win over .env, which wins over defaults.`;

const schema = z.object({
  port: z
    .string()
    .regex(/^\d+$/, 'must be a number')
    .transform(Number)
    .refine((port) => port >= 1 && port <= 65535, 'must be between 1 and 65535'),
  maxUploadBytes: z
    .string()
    .regex(/^\d+$/, 'must be a number')
    .transform(Number)
    .refine((bytes) => bytes >= 1 && Number.isSafeInteger(bytes), 'is out of range'),
  region: z.string().refine(isRegion, `must be one of: ${regions.map(({ id }) => id).join(', ')}`),
  accessKeyId: z.string().min(1, 'must not be empty'),
  secretAccessKey: z.string().min(1, 'must not be empty'),
});

const sources = {
  port: '--port / PORT',
  maxUploadBytes: '--max-upload-bytes / MAX_UPLOAD_BYTES',
  region: 'AWS_REGION',
  accessKeyId: 'AWS_ACCESS_KEY_ID',
  secretAccessKey: 'AWS_SECRET_ACCESS_KEY',
};

/** Returns undefined when help was requested. */
export function loadConfig(args: string[], env: NodeJS.ProcessEnv): Config | undefined {
  const flags = readFlags(args);
  if (flags.help) return undefined;

  const parsed = schema.safeParse({
    port: flags.port ?? env.PORT ?? '3000',
    maxUploadBytes: flags['max-upload-bytes'] ?? env.MAX_UPLOAD_BYTES ?? String(5 * 1024 ** 3),
    region: env.AWS_REGION ?? 'us-east-1',
    accessKeyId: env.AWS_ACCESS_KEY_ID ?? 'test',
    secretAccessKey: env.AWS_SECRET_ACCESS_KEY ?? 'test',
  });
  if (!parsed.success) {
    // Names the setting but never echoes its value, which could be a secret.
    throw new ConfigError(
      parsed.error.issues
        .map((issue) => `${sources[issue.path[0] as keyof typeof sources]} ${issue.message}.`)
        .join('\n'),
    );
  }

  const { port, region, maxUploadBytes, ...credentials } = parsed.data;
  try {
    return {
      port,
      region,
      maxUploadBytes,
      credentials,
      endpoint: trustEndpoint(
        flags.endpoint ?? env.AWS_ENDPOINT_URL ?? 'http://localhost:4566',
        flags['allow-endpoint'],
      ),
      warnings: /^(AKIA|ASIA)/.test(credentials.accessKeyId)
        ? [
            'AWS_ACCESS_KEY_ID looks like a real AWS key. Emulators do not need one; use "test" instead.',
          ]
        : [],
    };
  } catch (error) {
    if (error instanceof EndpointError) throw new ConfigError(error.message);
    throw error;
  }
}

function readFlags(args: string[]) {
  try {
    return parseArgs({
      args,
      options: {
        port: { type: 'string' },
        endpoint: { type: 'string' },
        'allow-endpoint': { type: 'string', multiple: true },
        'max-upload-bytes': { type: 'string' },
        help: { type: 'boolean' },
      },
    }).values;
  } catch (error) {
    throw new ConfigError(error instanceof Error ? error.message : String(error));
  }
}
