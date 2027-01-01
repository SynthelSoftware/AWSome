import { pipeline, Readable, Transform } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { isRegion, objectAddress } from '@awsome/shared';
import { Hono, type Context } from 'hono';
import type { AwsClients } from '../../aws.ts';
import type { Config } from '../../config.ts';
import { fail, failFromAws } from '../../responses.ts';

const minPartBytes = 5 * 1024 * 1024;
const maxParts = 10_000;

export const uploadPath = '/api/s3/objects/upload';

/** Files pass through in small parts. Neither route ever holds a whole object in memory. */
export function s3StreamingRoutes(
  clients: AwsClients,
  config: Pick<Config, 'credentials' | 'maxUploadBytes'>,
) {
  const app = new Hono();

  app.post('/api/s3/objects/upload', async (c) => {
    const where = { service: 's3', operation: 'PutObject' };
    const target = readTarget(c);
    if (typeof target === 'string') return fail(c, 400, 'ValidationError', target, where);

    const length = Number(c.req.header('content-length') ?? NaN);
    if (!Number.isSafeInteger(length) || length < 0) {
      return fail(c, 411, 'LengthRequired', 'The upload must state its size.', where);
    }
    if (length > config.maxUploadBytes) {
      const limit = `${config.maxUploadBytes.toLocaleString('en-US')} bytes`;
      return fail(
        c,
        413,
        'EntityTooLarge',
        `The file is larger than the limit of ${limit}.`,
        where,
      );
    }

    const { region, Bucket, Key } = target;
    const body = c.req.raw.body;
    const upload = new Upload({
      client: clients.s3(region),
      params: {
        Bucket,
        Key,
        Body: body ? exactly(body as ReadableStream, length) : '',
        ContentType: c.req.header('content-type') || 'application/octet-stream',
      },
      // S3 allows 10,000 parts, so very large files need larger ones.
      partSize: Math.max(minPartBytes, Math.ceil(length / maxParts)),
      queueSize: 4,
    });
    // Aborting also removes the parts already stored.
    const stop = () => void upload.abort();
    c.req.raw.signal.addEventListener('abort', stop, { once: true });
    try {
      const { ETag, VersionId } = await upload.done();
      return c.json({ ETag, VersionId });
    } catch (error) {
      return failFromAws(c, error, 'write', config.credentials, where);
    } finally {
      c.req.raw.signal.removeEventListener('abort', stop);
    }
  });

  app.get('/api/s3/objects/download', async (c) => {
    const where = { service: 's3', operation: 'GetObject' };
    const target = readTarget(c);
    if (typeof target === 'string') return fail(c, 400, 'ValidationError', target, where);

    const { region, ...address } = target;
    try {
      const object = await clients
        .s3(region)
        .send(new GetObjectCommand(address), { abortSignal: c.req.raw.signal });
      const headers = new Headers({
        'content-type': object.ContentType ?? 'application/octet-stream',
        'content-disposition': attachment(address.Key),
        'cache-control': 'no-store',
      });
      if (object.ContentLength !== undefined) {
        headers.set('content-length', String(object.ContentLength));
      }
      if (object.ETag) headers.set('etag', object.ETag);
      // Cancelling the download cancels this stream, which closes the emulator connection.
      const stream = Readable.toWeb(object.Body as Readable) as unknown as BodyInit;
      return c.body(stream as never, { headers });
    } catch (error) {
      return failFromAws(c, error, 'read', config.credentials, where);
    }
  });

  return app;
}

/** Returns a message when the address is not valid. */
function readTarget(c: Context) {
  const region = c.req.query('region');
  if (!isRegion(region)) return 'Choose a valid region.';
  const parsed = objectAddress.safeParse({
    Bucket: c.req.query('bucket'),
    Key: c.req.query('key'),
    VersionId: c.req.query('versionId'),
  });
  if (!parsed.success) return parsed.error.issues[0]?.message ?? 'The address is not valid.';
  return { region, ...parsed.data };
}

/** Fails when a body ends early, so a broken upload is never stored as a complete object. */
function exactly(body: ReadableStream, expected: number): Readable {
  let received = 0;
  const checked = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      received += chunk.length;
      done(received > expected ? new Error('The upload is longer than stated') : null, chunk);
    },
    flush(done) {
      done(received === expected ? null : new Error('The upload ended early'));
    },
  });
  // Unlike pipe(), this hands a lost connection on as an error instead of crashing the server.
  pipeline(Readable.fromWeb(body), checked, () => {});
  return checked;
}

function attachment(key: string): string {
  const name = key.split('/').findLast(Boolean) ?? 'download';
  const ascii = name.replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const encoded = encodeURIComponent(name.toWellFormed()).replace(
    /['()*]/g,
    (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}
