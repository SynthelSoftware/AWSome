import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import {
  isRegion,
  regionHeader,
  type ApiError,
  type ApiErrorBody,
  type Capabilities,
  type SystemConfig,
} from '@awsome/shared';
import { Hono, type Context } from 'hono';
import { createClients } from './aws.ts';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Config } from './config.ts';
import { normalizeAwsError } from './errors.ts';
import { getConnectionStatus, verifiedVersion } from './floci.ts';
import { describeOperations, findOperation } from './operations.ts';

const maxJsonBytes = 1024 * 1024;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

/** `webRoot` is the built web app. Without it only the API is served. */
export function createApp(
  config: Pick<Config, 'endpoint' | 'region' | 'credentials'>,
  webRoot?: string,
) {
  const app = new Hono();
  const clients = createClients(config);

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        // Cloudscape sets inline styles and embeds its fonts and images as data URLs.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        baseUri: ["'none'"],
        frameAncestors: ["'none'"],
      },
    }),
  );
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
    // Opening a page from a link on another site is fine. Calling the API from one is not.
    const crossSiteApi =
      c.req.header('sec-fetch-site') === 'cross-site' && c.req.path.startsWith('/api/');
    if (!sameOrigin || crossSiteApi) {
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

  app.get('/api/system/capabilities', async (c) => {
    const status = await getConnectionStatus(config.endpoint);
    return c.json<Capabilities>({
      backend: {
        name: 'Floci',
        verifiedVersion,
        ...(status.state === 'connected' && { runningVersion: status.version }),
      },
      services: describeOperations(),
    });
  });

  app.post('/api/:service/:operation', async (c) => {
    const { service, operation: name } = c.req.param();
    const where = { service, operation: name };
    const operation = findOperation(service, name);
    if (!operation) {
      return fail(c, 404, 'UnknownOperation', 'AWSome does not offer this operation.', where);
    }
    if (operation.status === 'unsupported') {
      const reason = operation.note ?? 'The emulator does not support this operation.';
      return fail(c, 501, 'UnsupportedOperation', reason, where);
    }
    const region = c.req.header(regionHeader);
    if (!isRegion(region)) {
      return fail(c, 400, 'InvalidRegion', 'Choose a valid region.', where);
    }
    const input = operation.input.safeParse(await c.req.json().catch(() => undefined));
    if (!input.success) {
      const message = input.error.issues[0]?.message ?? 'The request is not valid.';
      return fail(c, 400, 'ValidationError', message, where);
    }

    // Stops waiting when the time is up or when the browser cancels.
    const signal = AbortSignal.any([AbortSignal.timeout(operation.timeoutMs), c.req.raw.signal]);
    try {
      const output = await operation.run(input.data, { clients, region, signal });
      return c.json({ ...output, $metadata: undefined });
    } catch (error) {
      const failure = normalizeAwsError(error, operation.kind, Object.values(config.credentials));
      const { code, message, ...details } = failure.error;
      return fail(c, failure.status, code, message, { ...where, ...details });
    }
  });

  if (webRoot) {
    app.get('/assets/*', serveStatic({ root: webRoot }));
    app.get('/favicon.svg', serveStatic({ root: webRoot }));
    // Every other page address is handled by the router in the browser.
    const page = serveStatic({ path: path.join(webRoot, 'index.html') });
    app.get('*', (c, next) => (/^\/(api|assets)(\/|$)/.test(c.req.path) ? next() : page(c, next)));
  }

  app.notFound((c) => fail(c, 404, 'NotFound', 'There is no such API route.'));
  app.onError((error, c) => {
    const response = fail(c, 500, 'InternalError', 'The server hit an unexpected error.');
    // Only the name: a message could contain request data.
    console.error(`${c.req.method} ${c.req.path} failed: ${error.name}`);
    return response;
  });

  return app;
}

function fail(
  c: Context,
  status: ContentfulStatusCode,
  code: string,
  message: string,
  details: Partial<ApiError> = {},
) {
  return c.json<ApiErrorBody>(
    { error: { code, message, requestId: randomUUID(), retryable: false, ...details } },
    status,
  );
}
