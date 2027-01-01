import { expect, test, vi } from 'vitest';
import { identity } from '@awsome/shared';
import {
  createPackageUpdater,
  isNewer,
  updateCommand,
} from '../../apps/server/src/packageUpdate.ts';

test.each([
  ['/usr/local/lib/node_modules/@synthelsoftware/awsome', 'npm install -g'],
  ['C:\\Users\\a\\AppData\\Roaming\\npm\\node_modules\\@synthel\\awsome', 'npm install -g'],
  ['C:\\Users\\a\\AppData\\Local\\pnpm\\global\\5\\node_modules\\@synthel\\awsome', 'pnpm add -g'],
  ['/home/a/.bun/install/global/node_modules/@synthelsoftware/awsome', 'bun add -g'],
  ['/home/a/.config/yarn/global/node_modules/@synthelsoftware/awsome', 'yarn global add'],
  ['/opt/homebrew/Cellar/awsome/0.1.0/libexec', 'brew upgrade awsome'],
  [
    '/home/a/.npm/_npx/1a2b/node_modules/@synthelsoftware/awsome',
    'npx @synthelsoftware/awsome@latest',
  ],
])('%s is updated with %s', (location, text) => {
  expect(updateCommand(location).command.join(' ')).toContain(text);
});

test('offers only newer, finished versions', () => {
  expect(isNewer('0.10.0', '0.9.9')).toBe(true);
  expect(isNewer('1.0.0', '1.0.0')).toBe(false);
  expect(isNewer('0.9.0', '0.10.0')).toBe(false);
  expect(isNewer('2.0.0-beta.1', '1.0.0')).toBe(false);
  expect(isNewer('1.0.0; rm -rf', '0.1.0')).toBe(false);
});

const updater = (location: string, run = vi.fn(async () => undefined)) => {
  const restart = vi.fn();
  const readLatest = vi.fn(async () => '99.0.0');
  return { run, restart, updater: createPackageUpdater({ restart, location, readLatest, run }) };
};

test('installs the new version and restarts', async () => {
  const { updater: one, run, restart } = updater('/usr/lib/node_modules/x');
  expect(await one.available()).toEqual([{ name: 'AWSome', version: '99.0.0' }]);
  expect(one.start().state).toBe('running');
  one.start();
  await vi.waitFor(() => expect(restart).toHaveBeenCalledOnce());
  expect(run).toHaveBeenCalledExactlyOnceWith([
    'npm',
    'install',
    '-g',
    `${identity.packageName}@latest`,
  ]);
  expect(one.status()).toMatchObject({ state: 'done', restarting: true });
});

test('gives the command when it cannot update itself', async () => {
  const failing = vi.fn(async () => Promise.reject(new Error('no permission')));
  for (const [location, command] of [
    ['/home/a/.npm/_npx/1/node_modules/x', `npx ${identity.packageName}@latest`],
    ['/usr/lib/node_modules/x', `npm install -g ${identity.packageName}@latest`],
  ] as const) {
    const { updater: one, restart } = updater(location, failing);
    one.start();
    await vi.waitFor(() => expect(one.status().state).toBe('failed'));
    expect(one.status().problem).toContain(command);
    expect(restart).not.toHaveBeenCalled();
  }
});
