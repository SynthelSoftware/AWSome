import {
  cloudformationInputs,
  sqsInputs,
  type CloudformationOutputs,
  type SqsOutputs,
} from '@awsome/shared';
import { expect, test } from 'vitest';
import { testClient, uniqueName, useCleanup } from '../testClient.ts';

const { ok, refusal } = testClient<CloudformationOutputs>()('cloudformation', cloudformationInputs);
const sqs = testClient<SqsOutputs>()('sqs', sqsInputs);
const cleanup = useCleanup();

// YAML with a short function, which plain YAML parsers refuse.
const TemplateBody = `
Description: A queue
Parameters:
  Name:
    Type: String
    Description: Of the queue
  Secret:
    Type: String
    NoEcho: true
    Default: hidden
Resources:
  Orders:
    Type: AWS::SQS::Queue
    Properties:
      QueueName: !Ref Name
  Unknown:
    Type: AWS::Nothing::Here
Outputs:
  Url:
    Value: !Ref Orders
`;
const parameter = (ParameterValue: string) => ({ ParameterKey: 'Name', ParameterValue });

test('stacks from creation to deletion', { timeout: 60_000 }, async () => {
  const StackName = uniqueName();
  const summary = await ok('GetTemplateSummary', { TemplateBody });
  expect(summary.Parameters!.map(({ ParameterKey, NoEcho }) => [ParameterKey, NoEcho])).toEqual([
    ['Name', false],
    ['Secret', true],
  ]);
  expect(summary.ResourceTypes).toContain('AWS::SQS::Queue');
  const input = { StackName, TemplateBody, Parameters: [parameter(`${StackName}-a`)] };
  const wrong = await refusal('CreateStack', {
    ...input,
    StackName: '1',
    EnableTerminationProtection: true,
  });
  expect(wrong.message).toContain('starts with a letter');
  await ok('CreateStack', {
    ...input,
    Tags: [{ Key: 'team', Value: 'a' }],
    EnableTerminationProtection: true,
  });
  cleanup(async () => {
    // Already gone unless the test failed halfway.
    const { Stacks } = await ok('DescribeStacks', {});
    if (!Stacks?.some((one) => one.StackName === StackName)) return;
    await ok('UpdateTerminationProtection', { StackName, EnableTerminationProtection: false });
    await ok('DeleteStack', { StackName });
  });
  const read = async () => (await ok('DescribeStacks', { StackName })).Stacks![0]!;
  const reaches = (status: string) =>
    expect.poll(async () => (await read()).StackStatus, { timeout: 20_000 }).toBe(status);
  await reaches('CREATE_COMPLETE');
  const stack = await read();
  expect(stack).toMatchObject({
    EnableTerminationProtection: true,
    Tags: [{ Key: 'team', Value: 'a' }],
  });
  expect(stack.Outputs![0]).toMatchObject({ OutputKey: 'Url' });
  expect(stack.Outputs![0]!.OutputValue).toContain(`${StackName}-a`);
  expect((await refusal('DeleteStack', { StackName })).message).toMatch(/protection/i);
  expect((await ok('GetTemplate', { StackName })).TemplateBody).toBe(TemplateBody);

  // What the page uses to say that a resource was not really made.
  const { StackEvents } = await ok('DescribeStackEvents', { StackName: stack.StackId });
  const reasons = StackEvents!.filter((one) => one.LogicalResourceId === 'Unknown');
  expect(reasons.map((one) => one.ResourceStatusReason).join()).toContain('not supported by Floci');

  await ok('UpdateStack', {
    ...input,
    Parameters: [parameter(`${StackName}-b`), { ParameterKey: 'Secret', UsePreviousValue: true }],
  });
  await reaches('UPDATE_COMPLETE');
  const { StackResourceSummaries } = await ok('ListStackResources', { StackName });
  expect(
    StackResourceSummaries!.find((one) => one.LogicalResourceId === 'Orders')!.PhysicalResourceId,
  ).toContain(`${StackName}-b`);

  await ok('UpdateTerminationProtection', { StackName, EnableTerminationProtection: false });
  await ok('DeleteStack', { StackName });
  const names = async () => (await ok('DescribeStacks', {})).Stacks?.map((one) => one.StackName);
  await expect.poll(names, { timeout: 20_000 }).not.toContain(StackName);
  const { QueueUrls = [] } = await sqs.ok('ListQueues', { QueueNamePrefix: StackName });
  expect(QueueUrls).toEqual([]);
});
