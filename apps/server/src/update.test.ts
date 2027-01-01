import { expect, test, vi } from 'vitest';
import { createUpdater, type Run } from './update.ts';

/** Answers by the first words of the command. Everything else succeeds without output. */
async function update(answers: Record<string, string | Error>, development = false) {
  const calls: string[] = [];
  let pulled = false;
  const run: Run = async (command, args) => {
    const call = [command, ...args].join(' ');
    calls.push(call);
    if (call.startsWith('git pull')) pulled = true;
    const key = Object.keys(answers).find((start) => call.startsWith(start));
    const answer = key === undefined ? '' : answers[key]!;
    if (answer instanceof Error) throw answer;
    return call === 'git rev-parse HEAD' ? (pulled ? answer : 'old') : answer;
  };
  const restart = vi.fn();
  const updater = createUpdater({ development, restart, run });
  expect(updater.start().state).toBe('running');
  updater.start();
  await vi.waitFor(() => expect(updater.status().state).not.toBe('running'));
  return { calls, restart, status: updater.status() };
}
const running = { 'docker compose ps': 'abc' };

test('updates AWSome and Floci, then restarts', async () => {
  const { calls, restart, status } = await update({ 'git rev-parse': 'new', ...running });
  expect(calls).toEqual([
    'git status --porcelain --untracked-files=no',
    'git rev-parse HEAD',
    'git pull --ff-only',
    'git rev-parse HEAD',
    'npm ci',
    'npm run build',
    'docker compose ps --quiet floci',
    'docker compose pull --quiet floci',
    'docker compose up --detach floci',
  ]);
  expect(status).toMatchObject({ state: 'done', restarting: true });
  expect(restart).toHaveBeenCalledOnce();
});

test('does not rebuild or restart when nothing is new', async () => {
  const { calls, restart, status } = await update({ 'git rev-parse': 'old', ...running });
  expect(calls.join()).not.toContain('npm');
  expect(status).toMatchObject({ state: 'done', restarting: false });
  expect(restart).not.toHaveBeenCalled();
});

test('leaves changed files alone', async () => {
  const { calls, status } = await update({ 'git status': ' M README.md' });
  expect(calls).toHaveLength(1);
  expect(status.problem).toMatch(/were changed/);
});

test('goes back to the old version when the new one cannot be built', async () => {
  const secret = new Error('https://user:token@example.com');
  const { calls, restart, status } = await update({
    'git rev-parse': 'new',
    'npm run build': secret,
  });
  expect(calls.at(-1)).toBe('git reset --keep old');
  expect(status.state).toBe('failed');
  expect(JSON.stringify(status)).not.toContain('token');
  expect(restart).not.toHaveBeenCalled();
});

test('restarts a new AWSome even when Floci fails', async () => {
  const { restart, status } = await update({ 'git rev-parse': 'new', docker: new Error('none') });
  expect(status).toMatchObject({ state: 'failed', restarting: true });
  expect(restart).toHaveBeenCalledOnce();
});

test('updates only Floci in development, and only when it was started here', async () => {
  const { calls, status } = await update({}, true);
  expect(calls).toEqual(['docker compose ps --quiet floci']);
  expect(status.notes).toHaveLength(2);
});
