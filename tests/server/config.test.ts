import { expect, test } from 'vitest';
import { loadConfig } from '../../apps/server/src/config.ts';

test('uses safe defaults', () => {
  const config = loadConfig([], {});
  expect(config).toMatchObject({ port: 3000, region: 'us-east-1', warnings: [] });
  expect(config?.endpoint.url.origin).toBe('http://localhost:4566');
});

test('flags win over environment variables', () => {
  const env = { PORT: '4000', AWS_ENDPOINT_URL: 'http://localhost:1' };
  expect(loadConfig([], env)?.port).toBe(4000);
  const config = loadConfig(['--port', '5001', '--endpoint', 'http://127.0.0.1:2'], env);
  expect(config?.port).toBe(5001);
  expect(config?.endpoint.url.port).toBe('2');
});

test.each([
  [['--port', '0'], {}, 'PORT'],
  [['--port', '70000'], {}, 'PORT'],
  [['--port', 'abc'], {}, 'PORT'],
  [['--nope'], {}, 'nope'],
  [[], { AWS_REGION: 'moon-1' }, 'AWS_REGION'],
  [[], { AWS_ENDPOINT_URL: 'https://s3.amazonaws.com' }, 'AWS domain'],
  [['--endpoint', 'http://floci:4566'], {}, '--allow-endpoint'],
])('rejects %j %j', (args, env, message) => {
  expect(() => loadConfig(args, env)).toThrow(message);
});

test('accepts a host named with --allow-endpoint', () => {
  const args = ['--endpoint', 'http://floci:4566', '--allow-endpoint', 'floci'];
  expect(loadConfig(args, {})?.endpoint.url.hostname).toBe('floci');
});

test('warns about real-looking keys without repeating them', () => {
  const warnings = loadConfig([], { AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE' })?.warnings;
  expect(warnings).toHaveLength(1);
  expect(warnings?.[0]).not.toContain('AKIAEXAMPLE');
});

test('--help returns no configuration', () => {
  expect(loadConfig(['--help'], {})).toBeUndefined();
});
