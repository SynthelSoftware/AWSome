import path from 'node:path';
import { serveStatic } from '@hono/node-server/serve-static';
import {
  isRegion,
  regionHeader,
  type ApiErrorBody,
  type Capabilities,
  type SystemConfig,
} from '@awsome/shared';
import { Hono } from 'hono';
import { createClients } from './aws.ts';
import { bodyLimit } from 'hono/body-limit';
import { z } from 'zod';
import { secureHeaders } from 'hono/secure-headers';
import type { Config } from './config.ts';
import { getConnectionStatus, verifiedVersion } from './floci.ts';
import { describeOperations, findOperation } from './operations.ts';
import { fail, failFromAws } from './responses.ts';
import { s3StreamingRoutes, uploadPath } from './services/s3/streaming.ts';
import type { Telemetry } from './telemetry.ts';
import type { Updater } from './update.ts';

const maxJsonBytes = 1024 * 1024;
const loopbackHosts = new Set(['localhost', '127.0.0.1', '[::1]']);

const streamed: Record<string, string> = {
  [uploadPath]: 'PutObject',
  '/api/s3/objects/download': 'GetObject',
};
const readCode = async (response: Response) =>
  ((await response.json().catch(() => undefined)) as ApiErrorBody | undefined)?.error.code ??
  'Other';

/** `webRoot` is the built web app. Without it only the API is served. */
export function createApp(
  config: Pick<Config, 'endpoint' | 'region' | 'credentials' | 'maxUploadBytes'>,
  webRoot?: string,
  updater?: Updater,
  telemetry?: Telemetry,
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
  const limitBody = bodyLimit({
    maxSize: maxJsonBytes,
    onError: (c) => fail(c, 413, 'RequestTooLarge', 'The request body is larger than 1 MiB.'),
  });
  // Code is sent as Base64, inside JSON.
  const limitCode = bodyLimit({
    maxSize: 15 * 1024 * 1024,
    onError: (c) => fail(c, 413, 'RequestTooLarge', 'The .zip file must be at most 10 MB.'),
  });
  // Uploads have their own, larger limit.
  app.use((c, next) => {
    if (c.req.path === uploadPath) return next();
    const isCode = /^\/api\/lambda\/(CreateFunction|UpdateFunctionCode)$/.test(c.req.path);
    return isCode ? limitCode(c, next) : limitBody(c, next);
  });

  app.get('/api/system/config', (c) =>
    c.json<SystemConfig>({
      endpoint: config.endpoint.url.origin,
      defaultRegion: config.region,
      maxUploadBytes: config.maxUploadBytes,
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

  if (updater) {
    app.get('/api/system/update', (c) => {
      c.header('Cache-Control', 'no-store');
      return c.json(updater.status());
    });
    app.get('/api/system/updates', async (c) => {
      c.header('Cache-Control', 'no-store');
      return c.json(await updater.available());
    });
    app.post('/api/system/update', (c) => c.json(updater.start(), 202));
  }

  if (telemetry) {
    app.get('/api/system/telemetry', (c) => {
      c.header('Cache-Control', 'no-store');
      return c.json(telemetry.status());
    });
    app.put('/api/system/telemetry', async (c) => {
      const input = z
        .strictObject({ enabled: z.boolean() })
        .safeParse(await c.req.json().catch(() => undefined));
      if (!input.success) return fail(c, 400, 'ValidationError', 'The request is not valid.');
      telemetry.setEnabled(input.data.enabled);
      return c.json(telemetry.status());
    });
    app.use('/api/:service/*', async (c, next) => {
      const start = performance.now();
      await next();
      const [service = '', name = ''] = c.req.path.slice('/api/'.length).split(/\/(.*)/);
      const operation = streamed[c.req.path] ?? (findOperation(service, name) && name);
      // Only names from the registry are counted. A cancelled request says nothing.
      if (!operation || !telemetry.status().enabled || c.req.raw.signal.aborted) return;
      const code = c.res.ok ? undefined : await readCode(c.res.clone());
      telemetry.used(service, operation, performance.now() - start, code);
    });
  }

  app.route('/', s3StreamingRoutes(clients, config));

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
      return failFromAws(c, error, operation.kind, config.credentials, where);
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
