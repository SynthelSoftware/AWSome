import {
  cloudwatchInputs,
  logsInputs,
  type CloudwatchOutputs,
  type LogsOutputs,
} from '@awsome/shared';
import {
  CloudWatchClient,
  PutMetricDataCommand,
  type PutMetricDataInput,
} from '@aws-sdk/client-cloudwatch';
import { CloudWatchLogsClient, PutLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';
import { expect, test } from 'vitest';
import { emulator, testClient, uniqueName, useCleanup } from '../testClient.ts';

const cloudwatch = testClient<CloudwatchOutputs>()('cloudwatch', cloudwatchInputs);
const logs = testClient<LogsOutputs>()('logs', logsInputs);
const cleanup = useCleanup();

test('log groups, streams, events, retention and tags', async () => {
  const logGroupName = `/${uniqueName()}/app`;
  const wrong = await logs.refusal('CreateLogGroup', { logGroupName: 'no spaces' });
  expect(wrong.message).toContain('can contain only');
  await logs.ok('CreateLogGroup', { logGroupName, tags: { team: 'a' } });
  cleanup(() => logs.ok('DeleteLogGroup', { logGroupName }));
  await logs.ok('PutRetentionPolicy', { logGroupName, retentionInDays: 14 });
  const read = async () =>
    (await logs.ok('DescribeLogGroups', { logGroupNamePrefix: logGroupName })).logGroups![0]!;
  const group = await read();
  expect(group).toMatchObject({ logGroupName, retentionInDays: 14 });
  await logs.ok('DeleteRetentionPolicy', { logGroupName });
  expect((await read()).retentionInDays).toBeUndefined();

  const resourceArn = group.logGroupArn!;
  await logs.ok('TagResource', { resourceArn, tags: { stage: 'test' } });
  await logs.ok('UntagResource', { resourceArn, tagKeys: ['team'] });
  expect((await logs.ok('ListTagsForResource', { resourceArn })).tags).toEqual({ stage: 'test' });

  for (const logStreamName of ['one', 'two/[$LATEST]']) {
    await logs.ok('CreateLogStream', { logGroupName, logStreamName });
  }
  const now = Date.now();
  await new CloudWatchLogsClient(emulator).send(
    new PutLogEventsCommand({
      logGroupName,
      logStreamName: 'two/[$LATEST]',
      logEvents: [
        { timestamp: now - 1000, message: 'started' },
        { timestamp: now, message: 'ERROR no disk' },
      ],
    }),
  );
  const all = await logs.ok('FilterLogEvents', { logGroupName });
  expect(all.events!.map(({ message }) => message)).toEqual(['started', 'ERROR no disk']);
  const errors = await logs.ok('FilterLogEvents', {
    logGroupName,
    logStreamNames: ['two/[$LATEST]'],
    filterPattern: 'ERROR',
  });
  expect(errors.events).toMatchObject([{ message: 'ERROR no disk' }]);
  const late = await logs.ok('FilterLogEvents', { logGroupName, startTime: now });
  expect(late.events).toHaveLength(1);
  const { logStreams } = await logs.ok('DescribeLogStreams', {
    logGroupName,
    orderBy: 'LastEventTime',
    descending: true,
  });
  expect(logStreams!.map(({ logStreamName }) => logStreamName)[0]).toBe('two/[$LATEST]');
  await logs.ok('DeleteLogStream', { logGroupName, logStreamName: 'one' });
  expect((await logs.ok('DescribeLogStreams', { logGroupName })).logStreams).toHaveLength(1);
});

test('metrics, and an alarm that goes off', { timeout: 120_000 }, async () => {
  const Namespace = uniqueName();
  const Dimensions = [{ Name: 'Shop', Value: 'north' }];
  const client = new CloudWatchClient(emulator);
  const report = (Value: number) =>
    client.send(
      new PutMetricDataCommand({
        Namespace,
        MetricData: [{ MetricName: 'Orders', Dimensions, Value, Timestamp: new Date() }],
      } satisfies PutMetricDataInput),
    );
  await report(4);
  await report(8);
  const { Metrics } = await cloudwatch.ok('ListMetrics', { Namespace });
  expect(Metrics).toMatchObject([{ MetricName: 'Orders', Dimensions }]);
  const metric = { Namespace, MetricName: 'Orders', Dimensions };
  const { MetricDataResults } = await cloudwatch.ok('GetMetricData', {
    StartTime: new Date(Date.now() - 3_600_000).toISOString(),
    EndTime: new Date(Date.now() + 120_000).toISOString(),
    MetricDataQueries: [{ Id: 'a', MetricStat: { Metric: metric, Period: 3600, Stat: 'Maximum' } }],
  });
  expect(MetricDataResults![0]!.Values).toContain(8);

  const AlarmName = Namespace;
  const alarm = {
    AlarmName,
    ...metric,
    Statistic: 'Maximum',
    Period: 60,
    EvaluationPeriods: 1,
    DatapointsToAlarm: 1,
    Threshold: 5,
    ComparisonOperator: 'GreaterThanThreshold',
    TreatMissingData: 'missing',
  } as const;
  const wrong = await cloudwatch.refusal('PutMetricAlarm', { ...alarm, DatapointsToAlarm: 2 });
  expect(wrong.message).toContain('must not be more than');
  await cloudwatch.ok('PutMetricAlarm', alarm);
  cleanup(() => cloudwatch.ok('DeleteAlarms', { AlarmNames: [AlarmName] }));
  const read = async () =>
    (await cloudwatch.ok('DescribeAlarms', { AlarmNames: [AlarmName] })).MetricAlarms![0]!;
  expect(await read()).toMatchObject({ Threshold: 5, TreatMissingData: 'missing', Dimensions });
  await cloudwatch.ok('DisableAlarmActions', { AlarmNames: [AlarmName] });
  expect((await read()).ActionsEnabled).toBe(false);
  await cloudwatch.ok('EnableAlarmActions', { AlarmNames: [AlarmName] });
  expect((await read()).ActionsEnabled).toBe(true);
  await expect
    .poll(
      async () => {
        await report(9);
        return (await read()).StateValue;
      },
      { timeout: 100_000, interval: 5000 },
    )
    .toBe('ALARM');
  const history = await cloudwatch.ok('DescribeAlarmHistory', { AlarmName });
  expect(history.AlarmHistoryItems!.map(({ HistorySummary }) => HistorySummary).join()).toContain(
    'to ALARM',
  );
});
