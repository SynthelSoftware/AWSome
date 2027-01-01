import { randomUUID } from 'node:crypto';
import { regionHeader, type ApiErrorBody } from '@awsome/shared';
import { afterAll, expect } from 'vitest';
import type { z } from 'zod';
import { createApp } from '../../../apps/server/src/app.ts';
import { loadConfig } from '../../../apps/server/src/config.ts';

/** For what only the tests do, such as reporting a metric. */
export const emulator = {
  endpoint: 'http://localhost:4566',
  region: 'eu-west-1',
  credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
};

/** Calls one service through the local API, as the browser does. For integration tests. */
export function testClient<Outputs>() {
  const app = createApp(loadConfig([], process.env)!);
  return function forService<Inputs extends Record<string, z.ZodObject>>(
    service: string,
    inputs: Inputs,
  ) {
    type Name = keyof Inputs & string;
    async function send(operation: Name, input: object) {
      const response = await app.request(`/api/${service}/${operation}`, {
        method: 'POST',
        body: JSON.stringify(input),
        headers: {
          host: 'localhost:3000',
          origin: 'http://localhost:3000',
          [regionHeader]: 'eu-west-1',
        },
      });
      return { status: response.status, body: (await response.json()) as unknown };
    }
    async function ok<N extends Name>(operation: N, input: z.input<Inputs[N]>) {
      const { status, body } = await send(operation, input);
      expect([operation, status, body]).toEqual([operation, 200, expect.anything()]);
      return body as N extends keyof Outputs ? Outputs[N] : object;
    }
    /** The message of a call that must fail. */
    async function refusal(operation: Name, input: object) {
      expect(Object.keys(inputs)).toContain(operation);
      const { status, body } = await send(operation, input);
      expect([operation, status]).not.toEqual([operation, 200]);
      return (body as ApiErrorBody).error;
    }
    return { ok, refusal };
  };
}

export const uniqueName = () => `it-${randomUUID().slice(0, 8)}`;

/** Removes what the tests of a file made, newest first, even when a test fails. */
export function useCleanup() {
  const made: (() => Promise<unknown>)[] = [];
  afterAll(async () => {
    const failures: unknown[] = [];
    for (const remove of made.reverse()) {
      await remove().catch((error: unknown) => failures.push(error));
    }
    expect(failures).toEqual([]);
  }, 60_000);
  return (remove: () => Promise<unknown>) => void made.push(remove);
}
