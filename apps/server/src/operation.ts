import type { OperationCapability } from '@awsome/shared';
import type { z } from 'zod';
import type { AwsClients } from './aws.ts';

export interface CallContext {
  clients: AwsClients;
  region: string;
  signal: AbortSignal;
}

export interface Operation extends OperationCapability {
  timeoutMs: number;
  input: z.ZodType;
  /** Receives only input that has passed the schema. */
  run: (input: unknown, context: CallContext) => Promise<object>;
}

/** Ties the command's input type to its schema, which the registry itself cannot express. */
export function defineOperation<Input>(
  operation: Omit<Operation, 'input' | 'run'> & {
    input: z.ZodType<Input>;
    run: (input: Input, context: CallContext) => Promise<object>;
  },
): Operation {
  return { ...operation, run: (input, context) => operation.run(input as Input, context) };
}
