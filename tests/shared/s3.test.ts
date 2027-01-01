import { expect, test } from 'vitest';
import { bucketName, s3Inputs } from '../../packages/shared/src/s3.ts';

test.each(['abc', 'my.bucket-1', '1a2', 'a'.repeat(63)])('accepts bucket name %s', (name) => {
  expect(bucketName.safeParse(name).success).toBe(true);
});

test.each([
  ['ab', 'at least 3'],
  ['a'.repeat(64), 'at most 63'],
  ['Bad_Name', 'lowercase'],
  ['-abc', 'begin and end'],
  ['abc.', 'begin and end'],
  ['a..b', 'adjacent periods'],
  ['192.168.5.4', 'IP address'],
  ['xn--abc', 'reserved prefix'],
  ['abc-s3alias', 'reserved suffix'],
  ['abc--ol-s3', 'reserved suffix'],
  ['abc-an', 'reserved suffix'],
])('rejects bucket name %s', (name, reason) => {
  expect(bucketName.safeParse(name).error?.issues[0]?.message).toContain(reason);
});

test('deletion allows legacy names but not path tricks', () => {
  expect(s3Inputs.DeleteBucket.safeParse({ Bucket: 'Bad_Name' }).success).toBe(true);
  for (const Bucket of ['', '.', '..', 'a/b', 'a?b', 'a b']) {
    expect(s3Inputs.DeleteBucket.safeParse({ Bucket }).success).toBe(false);
  }
});

test('input schemas refuse unknown fields', () => {
  expect(s3Inputs.ListBuckets.safeParse({ Endpoint: 'x' }).success).toBe(false);
});
