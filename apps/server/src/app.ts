import { randomUUID } from 'node:crypto';
import type { ApiErrorBody, SystemConfig } from '@awsome/shared';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Config } from './config.ts';
import { getConnectionStatus } from './floci.ts';

const maxJsonBytes = 1024 * 1024;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

export function createApp(config: Pick<Config, 'endpoint' | 'region'>) {
  const app = new Hono();

  app.use(secureHeaders());
  app.use(async (c, next) => {
    const host = c.req.header('host') ?? '';
    // Stops DNS rebinding: a hostile site's own name can point here, but is never one of these.
    if (!loopbackHosts.has(URL.parse(`http://${host}`)?.hostname ?? '')) {
      return fail(c, 403, 'HostNotAllowed', 'This server only answers on localhost.');
    }
    // Browsers always send Origin on writes, so a write without one is refused too.
    const origin = c.req.header('origin');
    const isRead = c.req.method === 'GET' || c.req.method === 'HEAD';
    const sameOrigin = origin === undefined ? isRead : URL.parse(origin)?.host === host;
    if (!sameOrigin || c.req.header('sec-fetch-site') === 'cross-site') {
      return fail(c, 403, 'OriginNotAllowed', 'Requests from other sites are not allowed.');
    }
    await next();
  });
  app.use(
    bodyLimit({
      maxSize: maxJsonBytes,
      onError: (c) => fail(c, 413, 'RequestTooLarge', 'The request body is larger than 1 MiB.'),
    }),
  );

  app.get('/api/system/config', (c) =>
    c.json<SystemConfig>({
      endpoint: config.endpoint.url.origin,
      defaultRegion: config.region,
    }),
  );
  app.get('/api/system/status', async (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json(await getConnectionStatus(config.endpoint));
  });

  app.notFound((c) => fail(c, 404, 'NotFound', 'There is no such API route.'));
  app.onError((error, c) => {
    const response = fail(c, 500, 'InternalError', 'The server hit an unexpected error.');
    // Only the name: a message could contain request data.
    console.error(`${c.req.method} ${c.req.path} failed: ${error.name}`);
    return response;
  });

  return app;
}

function fail(c: Context, status: ContentfulStatusCode, code: string, message: string) {
  return c.json<ApiErrorBody>(
    { error: { code, message, requestId: randomUUID(), retryable: false } },
    status,
  );
}
