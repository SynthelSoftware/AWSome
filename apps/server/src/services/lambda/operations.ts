import http from 'node:http';
import https from 'node:https';
import { lambdaInputs, maxZipBytes } from '@awsome/shared';
import { directOperations } from '../../direct.ts';
import type { TrustedEndpoint } from '../../endpoint.ts';
import { defineOperation } from '../../operation.ts';

const { GetFunctionCode, Invoke, ...inputs } = lambdaInputs;

type Module = typeof import('@aws-sdk/client-lambda');
/** The SDK knows only the runtimes of its own release. */
type Loose = `${'CreateFunction' | 'UpdateFunctionConfiguration'}Command`;
type Sdk = Omit<Module, Loose> & Record<Loose, new (input: object) => object>;

export const lambdaOperations = {
  ...directOperations({
    inputs,
    reads: /^(List|Get)/,
    pageField: 'Marker',
    load: () => import('@aws-sdk/client-lambda') as Promise<object> as Promise<Sdk>,
    client: ({ clients, region }) => clients.lambda(region),
  }),
  GetFunctionCode: defineOperation({
    kind: 'read',
    status: 'supported',
    paginated: false,
    timeoutMs: 30_000,
    input: GetFunctionCode,
    run: async (input, { clients, region, signal }) => {
      const { GetFunctionCommand } = await import('@aws-sdk/client-lambda');
      const client = await clients.lambda(region);
      const { Code } = await client.send(new GetFunctionCommand(input), { abortSignal: signal });
      if (!Code?.Location) throw new Error('The function has no downloadable code.');
      return { zip: await download(Code.Location, clients.endpoint, signal) };
    },
  }),
  Invoke: defineOperation({
    kind: 'write',
    status: 'supported',
    paginated: false,
    // The longest a function may run, and the first download of its runtime image.
    timeoutMs: 25 * 60_000,
    input: Invoke,
    run: async ({ Payload, ...input }, { clients, region, signal }) => {
      const { InvokeCommand } = await import('@aws-sdk/client-lambda');
      const client = await clients.lambda(region);
      const answer = await client.send(
        new InvokeCommand({ ...input, Payload: new TextEncoder().encode(Payload) }),
        { abortSignal: signal },
      );
      return {
        StatusCode: answer.StatusCode,
        FunctionError: answer.FunctionError,
        ...(answer.LogResult && { log: Buffer.from(answer.LogResult, 'base64').toString() }),
        payload: new TextDecoder().decode(answer.Payload),
      };
    },
  }),
};

/** Only the path of the link counts: the request always goes to the trusted endpoint. */
async function download(location: string, { url, agent }: TrustedEndpoint, signal: AbortSignal) {
  const link = new URL(location);
  const target = new URL(url);
  // Joining them as text would read a path that starts with // as another host.
  target.pathname = link.pathname;
  target.search = link.search;
  const { get } = url.protocol === 'https:' ? https : http;
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    get(target, { agent, signal }, resolve).on('error', reject);
  });
  if (response.statusCode !== 200) {
    response.resume();
    throw new Error(`The code could not be read: HTTP ${response.statusCode}.`);
  }
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of response as AsyncIterable<Buffer>) {
    size += part.length;
    // Leaving the loop also closes the connection.
    if (size > maxZipBytes) throw new Error('The code is larger than 10 MB.');
    parts.push(part);
  }
  return Buffer.concat(parts).toString('base64');
}
