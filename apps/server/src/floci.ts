import http from 'node:http';
import https from 'node:https';
import type { ConnectionStatus } from '@awsome/shared';
import { z } from 'zod';
import type { TrustedEndpoint } from './endpoint.ts';

/** The version in compose.yaml, which the integration tests run against. */
export const verifiedVersion = '2.8.0';

const timeoutMs = 3000;
const maxBytes = 256 * 1024;

const health = z.object({
  status: z.string(),
  version: z.string(),
  services: z.record(z.string(), z.string()),
});

/** Asks Floci's own health route, so another program on the port never looks connected. */
export async function getConnectionStatus(endpoint: TrustedEndpoint): Promise<ConnectionStatus> {
  let response: { status: number; body: string };
  try {
    response = await get(new URL('/_floci/health', endpoint.url), endpoint.agent);
  } catch (error) {
    return { state: 'unreachable', ...describe(error) };
  }

  if (response.status !== 200) {
    return {
      state: 'unhealthy',
      message: `The endpoint answered HTTP ${response.status} instead of a Floci health report.`,
    };
  }
  const report = health.safeParse(parseJson(response.body));
  if (!report.success) {
    return {
      state: 'unhealthy',
      message: 'The endpoint answered, but it does not look like Floci.',
    };
  }
  if (report.data.status !== 'UP') {
    return { state: 'unhealthy', message: `Floci reports its status as ${report.data.status}.` };
  }
  return {
    state: 'connected',
    backend: 'Floci',
    version: report.data.version,
    serviceCount: Object.values(report.data.services).filter((state) => state === 'running').length,
  };
}

// node:http never follows redirects, and it accepts the guarded agent. fetch does neither.
function get(url: URL, agent: http.Agent): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === 'https:' ? https : http;
    client
      .get(url, { agent, signal: AbortSignal.timeout(timeoutMs) }, (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        response.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > maxBytes) response.destroy(new Error('Response too large'));
          else chunks.push(chunk);
        });
        response.on('end', () =>
          resolve({
            status: response.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
          }),
        );
        response.on('error', reject);
      })
      .on('error', reject);
  });
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function describe(error: unknown): { code: string; message: string } {
  const code = error instanceof Error && 'code' in error ? String(error.code) : 'Unknown';
  if (error instanceof Error && error.name === 'AbortError') {
    return { code: 'Timeout', message: `No answer within ${timeoutMs / 1000} seconds.` };
  }
  switch (code) {
    case 'ECONNREFUSED':
      return { code, message: 'Nothing is listening at this address.' };
    case 'ECONNRESET':
      return { code, message: 'The connection was closed before an answer arrived.' };
    case 'ENOTFOUND':
      return { code, message: 'The host name could not be found.' };
    case 'EndpointNotAllowed':
      return { code, message: 'The host name resolved to an address that is not allowed.' };
    default:
      return { code, message: 'The connection failed.' };
  }
}
