import { iamInputs, lambdaInputs, type IamOutputs, type LambdaOutputs } from '@awsome/shared';
import { expect, test } from 'vitest';
import { testClient, uniqueName, useCleanup } from '../testClient.ts';

const lambda = testClient<LambdaOutputs>()('lambda', lambdaInputs);
const iam = testClient<IamOutputs>()('iam', iamInputs);
const cleanup = useCleanup();

/** Two .zip files with an index.mjs: one returns its event and GREETING, the other always fails. */
const first =
  'UEsDBBQAAAAAAAAAIV75VwKGVwAAAFcAAAAJAAAAaW5kZXgubWpzZXhwb3J0IGNvbnN0IGhhbmRsZXI9YXN5bmMoZSk9Pntjb25zb2xlLmxvZygnc2VlbicpO3JldHVybntlLGc6cHJvY2Vzcy5lbnYuR1JFRVRJTkd9fTsKUEsBAhQDFAAAAAAAAAAhXvlXAoZXAAAAVwAAAAkAAAAAAAAAAAAAAO0BAAAAAGluZGV4Lm1qc1BLBQYAAAAAAQABADcAAAB+AAAAAAA=';
const second =
  'UEsDBBQAAAAAAAAAIV5ILzmhOwAAADsAAAAJAAAAaW5kZXgubWpzZXhwb3J0IGNvbnN0IGhhbmRsZXI9YXN5bmMoKT0+e3Rocm93IG5ldyBFcnJvcignYnJva2VuJyl9OwpQSwECFAMUAAAAAAAAACFeSC85oTsAAAA7AAAACQAAAAAAAAAAAAAA7QEAAAAAaW5kZXgubWpzUEsFBgAAAAABAAEANwAAAGIAAAAAAA==';

async function makeFunction() {
  const name = uniqueName();
  await iam.ok('CreateRole', {
    RoleName: name,
    AssumeRolePolicyDocument: JSON.stringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Principal: { Service: 'lambda.amazonaws.com' },
          Action: 'sts:AssumeRole',
        },
      ],
    }),
  });
  cleanup(() => iam.ok('DeleteRole', { RoleName: name }));
  const { Role } = await iam.ok('GetRole', { RoleName: name });
  const input = {
    FunctionName: name,
    Runtime: 'nodejs24.x',
    Handler: 'index.handler',
    Role: Role.Arn,
    Architectures: [process.arch === 'arm64' ? 'arm64' : 'x86_64'],
    Code: { ZipFile: first },
    MemorySize: 128,
    Timeout: 30,
    EphemeralStorage: { Size: 512 },
    Tags: { team: 'a' },
  } as const;
  await lambda.ok('CreateFunction', { ...input, Architectures: [...input.Architectures] });
  cleanup(() => lambda.ok('DeleteFunction', { FunctionName: name }));
  return { name, input };
}

test('functions, their code, configuration and tags', async () => {
  const { name: FunctionName, input } = await makeFunction();
  const wrong = await lambda.refusal('CreateFunction', { ...input, MemorySize: 64 });
  expect(wrong.message).toContain('between 128 and 10,240');
  const { Functions } = await lambda.ok('ListFunctions', {});
  expect(Functions!.find((one) => one.FunctionName === FunctionName)).toMatchObject({
    Runtime: 'nodejs24.x',
    Handler: 'index.handler',
  });
  expect((await lambda.ok('GetFunctionCode', { FunctionName })).zip).toBe(first);
  await lambda.ok('UpdateFunctionCode', { FunctionName, ZipFile: second });
  expect((await lambda.ok('GetFunctionCode', { FunctionName })).zip).toBe(second);

  await lambda.ok('UpdateFunctionConfiguration', {
    FunctionName,
    Timeout: 900,
    MemorySize: 256,
    EphemeralStorage: { Size: 1024 },
    Description: 'changed',
    Environment: { Variables: { GREETING: 'hi' } },
  });
  const { Configuration } = await lambda.ok('GetFunction', { FunctionName });
  expect(Configuration).toMatchObject({
    Timeout: 900,
    MemorySize: 256,
    EphemeralStorage: { Size: 1024 },
    Description: 'changed',
    Environment: { Variables: { GREETING: 'hi' } },
  });

  const Resource = Configuration.FunctionArn;
  await lambda.ok('TagResource', { Resource, Tags: { stage: 'test' } });
  await lambda.ok('UntagResource', { Resource, TagKeys: ['team'] });
  expect((await lambda.ok('GetFunction', { FunctionName })).Tags).toEqual({ stage: 'test' });
});

// Downloads the runtime image, about 200 MB, so it runs only where that was agreed to.
test.runIf(process.env.CI || process.env.AWSOME_LAMBDA_IMAGES)(
  'functions really run',
  { timeout: 240_000 },
  async () => {
    const { name: FunctionName } = await makeFunction();
    await lambda.ok('UpdateFunctionConfiguration', {
      FunctionName,
      Environment: { Variables: { GREETING: 'hi' } },
    });
    const run = () =>
      lambda.ok('Invoke', {
        FunctionName,
        InvocationType: 'RequestResponse',
        LogType: 'Tail',
        Payload: '{"a":"é"}',
      });
    const answer = await run();
    expect(JSON.parse(answer.payload)).toEqual({ e: { a: 'é' }, g: 'hi' });
    expect(answer.FunctionError).toBeUndefined();
    expect(answer.log).toContain('seen');
    await lambda.ok('UpdateFunctionCode', { FunctionName, ZipFile: second });
    await expect
      .poll(async () => (await run()).FunctionError, { timeout: 60_000, interval: 2000 })
      .toBe('Unhandled');
  },
);
