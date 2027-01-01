import { z } from './zod.ts';

const FunctionName = z
  .string()
  .min(1, 'Enter a name for the function.')
  .max(64, 'The function name must be at most 64 characters.')
  .regex(/^[\w-]+$/, 'The name can contain only letters, numbers, hyphens and underscores.');

/** The runtimes AWS supports, newest first, from its documentation on 2027-01-01. */
export const runtimes = {
  'nodejs26.x': 'Node.js 26.x',
  'nodejs24.x': 'Node.js 24.x',
  'nodejs22.x': 'Node.js 22.x',
  'python3.15': 'Python 3.15',
  'python3.14': 'Python 3.14',
  'python3.13': 'Python 3.13',
  'python3.12': 'Python 3.12',
  'python3.11': 'Python 3.11',
  java25: 'Java 25',
  java21: 'Java 21',
  java17: 'Java 17',
  java11: 'Java 11',
  dotnet10: '.NET 10',
  'ruby4.0': 'Ruby 4.0',
  'ruby3.4': 'Ruby 3.4',
  'ruby3.3': 'Ruby 3.3',
  'provided.al2023': 'Amazon Linux 2023 (custom runtime)',
} as const;
export type Runtime = keyof typeof runtimes;
const Runtime = z.enum(Object.keys(runtimes) as Runtime[], 'Choose a runtime.');

const whole = (what: string, min: number, max: number, unit: string) => {
  const message = `The ${what} must be between ${min.toLocaleString('en-US')} and ${max.toLocaleString('en-US')} ${unit}.`;
  return z.int(message).min(min, message).max(max, message);
};
const Role = z
  .string()
  .regex(/^arn:[\w-]+:iam::\d{12}:role\/[\w+=,.@/-]+$/, 'Choose an execution role.');
const Handler = z
  .string()
  .min(1, 'Enter a handler.')
  .max(128, 'The handler must be at most 128 characters.')
  .regex(/^\S+$/, 'The handler must not contain spaces.');
const Description = z
  .string()
  .max(256, 'The description must be at most 256 characters.')
  .optional();
const Environment = z.strictObject({
  Variables: z
    .record(
      z
        .string()
        .regex(
          /^[a-zA-Z]\w+$/,
          'The name of a variable needs at least two characters, begins with a letter, and contains only letters, numbers and underscores.',
        ),
      z.string(),
    )
    .refine(
      (all) => new TextEncoder().encode(JSON.stringify(all)).length <= 4096,
      'All environment variables together must be at most 4 KB.',
    ),
});
/** Ten megabytes, as Base64. AWS itself takes up to 50 MB this way. */
export const maxZipBytes = 10 * 1024 * 1024;
const ZipFile = z
  .base64()
  .min(1, 'Add some code first.')
  .max(Math.ceil(maxZipBytes / 3) * 4, 'The .zip file must be at most 10 MB.')
  .transform((text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)));

const settings = {
  Handler,
  Runtime,
  Role,
  Description,
  MemorySize: whole('memory', 128, 10_240, 'MB'),
  // AWS documents 1,800 since 2026. Floci 2.8.0 still takes at most 900.
  Timeout: whole('timeout', 1, 900, 'seconds'),
  EphemeralStorage: z.strictObject({ Size: whole('ephemeral storage', 512, 10_240, 'MB') }),
};
const page = { Marker: z.string().min(1).optional() };
const functionOnly = z.strictObject({ FunctionName });
const FunctionArn = z.string().regex(/^arn:[\w-]+:lambda:[\w-]+:\d{12}:function:[\w-]+$/);
const UUID = z.uuid('Choose a trigger.');
const BatchSize = whole('batch size', 1, 10_000, 'records');

export const lambdaInputs = {
  ListFunctions: z.strictObject(page),
  GetFunction: functionOnly,
  /** Not an AWS operation: reads the code that GetFunction links to. */
  GetFunctionCode: functionOnly,
  CreateFunction: z.strictObject({
    FunctionName,
    ...settings,
    Architectures: z.array(z.enum(['x86_64', 'arm64'])).length(1),
    Code: z.strictObject({ ZipFile }),
    Tags: z.record(z.string().min(1).max(128), z.string().max(256)).optional(),
  }),
  UpdateFunctionCode: z.strictObject({ FunctionName, ZipFile }),
  UpdateFunctionConfiguration: z.strictObject({
    FunctionName,
    ...z.object({ ...settings, Environment }).partial().shape,
  }),
  DeleteFunction: functionOnly,
  Invoke: z.strictObject({
    FunctionName,
    InvocationType: z.enum(['RequestResponse', 'Event']),
    LogType: z.literal('Tail').optional(),
    Payload: z
      .string()
      .max(1_000_000, 'The event must be at most 1 MB.')
      .refine((text) => {
        try {
          JSON.parse(text);
          return true;
        } catch {
          return false;
        }
      }, 'The event must be valid JSON.'),
  }),
  ListEventSourceMappings: z.strictObject({
    FunctionName: FunctionName.optional(),
    EventSourceArn: z.string().startsWith('arn:').optional(),
    ...page,
  }),
  CreateEventSourceMapping: z.strictObject({
    FunctionName,
    EventSourceArn: z.string().startsWith('arn:', 'Choose a source.'),
    BatchSize,
    Enabled: z.boolean(),
    StartingPosition: z.enum(['LATEST', 'TRIM_HORIZON']).optional(),
  }),
  UpdateEventSourceMapping: z.strictObject({
    UUID,
    BatchSize: BatchSize.optional(),
    Enabled: z.boolean().optional(),
  }),
  DeleteEventSourceMapping: z.strictObject({ UUID }),
  TagResource: z.strictObject({
    Resource: FunctionArn,
    Tags: z.record(z.string().min(1).max(128), z.string().max(256)),
  }),
  UntagResource: z.strictObject({
    Resource: FunctionArn,
    TagKeys: z.array(z.string().min(1).max(128)).min(1).max(50),
  }),
};
export type LambdaInput<Name extends keyof typeof lambdaInputs> = z.input<
  (typeof lambdaInputs)[Name]
>;

export interface LambdaFunction {
  FunctionName: string;
  FunctionArn: string;
  Runtime?: Runtime;
  Role: string;
  Handler?: string;
  Description?: string;
  CodeSize?: number;
  CodeSha256?: string;
  Timeout?: number;
  MemorySize?: number;
  LastModified?: string;
  State?: string;
  StateReason?: string;
  LastUpdateStatus?: string;
  Architectures?: string[];
  EphemeralStorage?: { Size: number };
  Environment?: { Variables?: Record<string, string> };
  PackageType?: string;
}
export interface EventSourceMapping {
  UUID: string;
  EventSourceArn?: string;
  FunctionArn?: string;
  State?: string;
  BatchSize?: number;
  LastProcessingResult?: string;
}
export interface LambdaOutputs {
  ListFunctions: { Functions?: LambdaFunction[]; NextMarker?: string };
  GetFunction: { Configuration: LambdaFunction; Tags?: Record<string, string> };
  GetFunctionCode: { zip: string };
  CreateFunction: LambdaFunction;
  Invoke: {
    StatusCode?: number;
    FunctionError?: string;
    /** The end of the log, readable. */
    log?: string;
    payload: string;
  };
  ListEventSourceMappings: { EventSourceMappings?: EventSourceMapping[]; NextMarker?: string };
  CreateEventSourceMapping: EventSourceMapping;
}
