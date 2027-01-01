import { expect, test } from 'vitest';
import { normalizeAwsError } from '../../apps/server/src/errors.ts';

const awsError = (name: string, message: string, httpStatusCode: number) =>
  Object.assign(new Error(message), { name, $metadata: { httpStatusCode, requestId: 'req-1' } });
const networkError = (code: string) => Object.assign(new Error('10.0.0.1 secret detail'), { code });

test('keeps the AWS code, message, status and request ID', () => {
  expect(normalizeAwsError(awsError('BucketNotEmpty', 'Not empty', 409), 'write', [])).toEqual({
    status: 409,
    error: { code: 'BucketNotEmpty', message: 'Not empty', requestId: 'req-1', retryable: false },
  });
});

test('only reads are retryable after a server error or timeout', () => {
  const failures = [awsError('InternalError', 'x', 500), new DOMException('x', 'TimeoutError')];
  for (const failure of failures) {
    expect(normalizeAwsError(failure, 'read', []).error.retryable).toBe(true);
    expect(normalizeAwsError(failure, 'write', []).error.retryable).toBe(false);
  }
  expect(normalizeAwsError(failures[1], 'write', []).error.message).toContain('may still have');
});

test('never passes on a redirect status', () => {
  expect(normalizeAwsError(awsError('PermanentRedirect', 'x', 301), 'read', []).status).toBe(502);
});

test('hides secrets and unknown error details', () => {
  const secret = 'a-long-secret-access-key';
  const { error } = normalizeAwsError(awsError('X', `key ${secret} bad`, 403), 'read', [secret]);
  expect(error.message).toBe('key [hidden] bad');
  for (const unknown of [
    networkError('ECONNREFUSED'),
    networkError('EWEIRD'),
    new Error('detail'),
  ]) {
    expect(normalizeAwsError(unknown, 'read', []).error.message).not.toContain('detail');
  }
});
