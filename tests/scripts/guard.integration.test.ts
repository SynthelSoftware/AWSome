import http from 'node:http';
import { expect, test } from 'vitest';

const status = (path: string, headers: http.OutgoingHttpHeaders) =>
  new Promise((resolve, reject) => {
    http
      .get({ host: '127.0.0.1', port: 4566, path, headers }, (answer) => {
        answer.resume();
        resolve(answer.statusCode);
      })
      .on('error', reject);
  });

test('compose.yaml keeps websites away from the emulator', async () => {
  const path = '/_floci/health';
  expect(await status(path, { host: 'localhost:4566' })).toBe(200);
  expect(await status(path, { host: 'localhost:4566', origin: 'https://evil.test' })).toBe(403);
  expect(await status(path, { host: 'evil.test:4566' })).toBe(403);
});
