import { randomUUID } from 'node:crypto';
import type { ApiError, ApiErrorBody } from '@awsome/shared';
import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { Config } from './config.ts';
import { normalizeAwsError } from './errors.ts';

export function fail(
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

export function failFromAws(
  c: Context,
  error: unknown,
  kind: 'read' | 'write',
  credentials: Config['credentials'],
  where: { service: string; operation: string },
) {
  const failure = normalizeAwsError(error, kind, Object.values(credentials));
  const { code, message, ...details } = failure.error;
  return fail(c, failure.status, code, message, { ...where, ...details });
}
