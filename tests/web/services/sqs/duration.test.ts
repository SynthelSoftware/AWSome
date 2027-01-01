import { expect, test } from 'vitest';
import {
  durationText,
  toDuration,
  toSeconds,
} from '../../../../apps/web/src/services/sqs/duration.ts';

test('times keep their value in the largest whole unit', () => {
  for (const seconds of [0, 1, 30, 60, 90, 3600, 345_600, 1_209_600]) {
    expect(toSeconds(toDuration(seconds))).toBe(String(seconds));
  }
  expect([0, 1, 90, 60, 43_200, 345_600].map(durationText)).toEqual([
    '0 Seconds',
    '1 Second',
    '90 Seconds',
    '1 Minute',
    '12 Hours',
    '4 Days',
  ]);
  expect(toSeconds({ amount: ' ', unit: 'Days' })).toBe('');
});
