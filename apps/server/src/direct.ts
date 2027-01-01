import type { z } from 'zod';
import type { CallContext, Operation } from './operation.ts';

type Inputs = Record<string, z.ZodObject>;
type Name<Schemas> = keyof Schemas & string;
/** The SDK's command classes. A schema whose input a command does not take fails to compile. */
type Commands<Schemas extends Inputs> = {
  [N in Name<Schemas> as `${N}Command`]: new (input: z.output<Schemas[N]>) => object;
};
interface Client {
  send: (command: never, options: { abortSignal: AbortSignal }) => Promise<object>;
}

interface Service<Schemas extends Inputs> {
  inputs: Schemas;
  reads: RegExp;
  /** The input field that asks for the next page. */
  pageField: string;
  /** Imports the SDK, which is slow and large, when the service is first used. */
  load: () => Promise<Commands<Schemas>>;
  client: (context: CallContext) => Promise<Client>;
  /** Milliseconds, for operations that may take longer than the usual 15 seconds. */
  timeouts?: Partial<Record<Name<Schemas>, number>>;
}

/** The operations of a service whose commands take the checked input as it is. */
export function directOperations<Schemas extends Inputs>(service: Service<Schemas>) {
  const define = (name: Name<Schemas>): Operation => ({
    kind: service.reads.test(name) ? 'read' : 'write',
    // Listed in the schemas only when the service's integration test proves it. Keep
    // docs/SUPPORT_MATRIX.md in step.
    status: 'supported',
    paginated: service.pageField in service.inputs[name]!.shape,
    timeoutMs: service.timeouts?.[name] ?? 15_000,
    input: service.inputs[name]!,
    run: async (input, context) => {
      const [commands, client] = await Promise.all([service.load(), service.client(context)]);
      const Command = commands[`${name}Command` as keyof typeof commands] as new (
        input: unknown,
      ) => never;
      return client.send(new Command(input), { abortSignal: context.signal });
    },
  });
  return Object.fromEntries(
    Object.keys(service.inputs).map((name) => [name, define(name as Name<Schemas>)]),
  ) as Record<Name<Schemas>, Operation>;
}
