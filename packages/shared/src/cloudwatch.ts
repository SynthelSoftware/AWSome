import { z } from './zod.ts';
import { tagSet, type Tag } from './tags.ts';

const text = (what: string, max: number) =>
  z.string().min(1, `Enter ${what}.`).max(max, `This must be at most ${max} characters.`);
const AlarmName = text('a name for the alarm', 255);
const NextToken = z.string().min(1).optional();
const Dimensions = z
  .array(z.strictObject({ Name: z.string().min(1).max(255), Value: z.string().min(1).max(1024) }))
  .max(30);
const metric = { Namespace: text('a namespace', 255), MetricName: text('a metric name', 255) };

export const statistics = ['Average', 'Sum', 'Minimum', 'Maximum', 'SampleCount'] as const;
/** AWS allows 10 and 30 seconds and every multiple of a minute. These are the console's. */
export const periods = [60, 300, 900, 3600, 21_600, 86_400] as const;
const Period = z.literal(periods, 'Choose a period.');
export const comparisons = {
  GreaterThanThreshold: 'Greater than',
  GreaterThanOrEqualToThreshold: 'Greater than or equal to',
  LessThanOrEqualToThreshold: 'Lower than or equal to',
  LessThanThreshold: 'Lower than',
} as const;
export const missingData = {
  missing: 'Treat missing data as missing',
  ignore: 'Treat missing data as ignore (maintain the alarm state)',
  breaching: 'Treat missing data as bad (breaching threshold)',
  notBreaching: 'Treat missing data as good (not breaching threshold)',
} as const;
const keysOf = <T extends object>(table: T) => Object.keys(table) as (keyof T & string)[];
const actions = z.array(z.string().startsWith('arn:', 'Choose a topic.')).max(5).optional();
const points = (what: string) => z.int(`Enter the ${what}.`).min(1, `Enter the ${what}.`).max(1440);

export const cloudwatchTags = tagSet(50);
export const cloudwatchInputs = {
  ListMetrics: z.strictObject({ Namespace: metric.Namespace.optional(), NextToken }),
  GetMetricData: z.strictObject({
    StartTime: z.coerce.date(),
    EndTime: z.coerce.date(),
    MetricDataQueries: z
      .array(
        z.strictObject({
          Id: z.string().regex(/^[a-z]\w*$/),
          MetricStat: z.strictObject({
            Metric: z.strictObject({ ...metric, Dimensions: Dimensions.optional() }),
            Period,
            Stat: z.enum(statistics),
          }),
        }),
      )
      .min(1)
      .max(50),
    NextToken,
  }),
  DescribeAlarms: z.strictObject({ AlarmNames: z.array(AlarmName).max(100).optional(), NextToken }),
  DescribeAlarmHistory: z.strictObject({ AlarmName, NextToken }),
  PutMetricAlarm: z
    .strictObject({
      AlarmName,
      AlarmDescription: z
        .string()
        .max(1024, 'The description must be at most 1,024 characters.')
        .optional(),
      ActionsEnabled: z.boolean().optional(),
      AlarmActions: actions,
      OKActions: actions,
      InsufficientDataActions: actions,
      ...metric,
      Dimensions: Dimensions.optional(),
      Statistic: z.enum(statistics),
      Period,
      EvaluationPeriods: points('number of periods'),
      DatapointsToAlarm: points('number of datapoints'),
      Threshold: z.number('Enter a threshold.'),
      ComparisonOperator: z.enum(keysOf(comparisons)),
      TreatMissingData: z.enum(keysOf(missingData)),
    })
    .refine((alarm) => alarm.DatapointsToAlarm <= alarm.EvaluationPeriods, {
      message: 'The datapoints to alarm must not be more than the periods.',
      path: ['DatapointsToAlarm'],
    }),
  EnableAlarmActions: z.strictObject({ AlarmNames: z.array(AlarmName).min(1).max(100) }),
  DisableAlarmActions: z.strictObject({ AlarmNames: z.array(AlarmName).min(1).max(100) }),
  DeleteAlarms: z.strictObject({ AlarmNames: z.array(AlarmName).min(1).max(100) }),
};
export type Statistic = (typeof statistics)[number];
export type Period = (typeof periods)[number];
export type CloudwatchInput<Name extends keyof typeof cloudwatchInputs> = z.input<
  (typeof cloudwatchInputs)[Name]
>;

export interface Metric {
  Namespace: string;
  MetricName: string;
  Dimensions?: { Name: string; Value: string }[];
}
export interface MetricAlarm extends Metric {
  AlarmName: string;
  AlarmArn: string;
  AlarmDescription?: string;
  ActionsEnabled?: boolean;
  AlarmActions?: string[];
  OKActions?: string[];
  InsufficientDataActions?: string[];
  StateValue: 'OK' | 'ALARM' | 'INSUFFICIENT_DATA';
  StateReason?: string;
  StateUpdatedTimestamp?: string;
  Statistic?: Statistic;
  Period?: number;
  EvaluationPeriods?: number;
  DatapointsToAlarm?: number;
  Threshold?: number;
  ComparisonOperator?: keyof typeof comparisons;
  TreatMissingData?: keyof typeof missingData;
}
interface Paged {
  NextToken?: string;
}
export interface CloudwatchOutputs {
  ListMetrics: Paged & { Metrics?: Metric[] };
  GetMetricData: Paged & {
    MetricDataResults?: { Id: string; Timestamps?: string[]; Values?: number[] }[];
  };
  DescribeAlarms: Paged & { MetricAlarms?: MetricAlarm[] };
  DescribeAlarmHistory: Paged & {
    AlarmHistoryItems?: { Timestamp: string; HistoryItemType: string; HistorySummary: string }[];
  };
}

/** The days after which CloudWatch Logs can delete events. Anything else is refused. */
export const retentionDays = [
  1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1096, 1827, 2192, 2557, 2922, 3288,
  3653,
] as const;
const logGroupName = z
  .string()
  .min(1, 'Enter a name for the log group.')
  .max(512, 'The name must be at most 512 characters.')
  .regex(
    /^[\w./#-]+$/,
    'The name can contain only letters, numbers and these characters: _ - / . #',
  );
const logStreamName = z
  .string()
  .min(1, 'Enter a name for the log stream.')
  .max(512, 'The name must be at most 512 characters.')
  .regex(/^[^:*]+$/, 'The name must not contain a colon or an asterisk.');
const token = z.string().min(1).optional();
const resourceArn = z.string().startsWith('arn:');

export const logsInputs = {
  DescribeLogGroups: z.strictObject({
    logGroupNamePrefix: logGroupName.optional(),
    nextToken: token,
  }),
  CreateLogGroup: z.strictObject({
    logGroupName,
    tags: z.record(z.string().min(1).max(128), z.string().max(256)).optional(),
  }),
  DeleteLogGroup: z.strictObject({ logGroupName }),
  PutRetentionPolicy: z.strictObject({
    logGroupName,
    retentionInDays: z.literal(retentionDays, 'Choose a retention.'),
  }),
  DeleteRetentionPolicy: z.strictObject({ logGroupName }),
  DescribeLogStreams: z.strictObject({
    logGroupName,
    orderBy: z.enum(['LogStreamName', 'LastEventTime']).optional(),
    descending: z.boolean().optional(),
    nextToken: token,
  }),
  CreateLogStream: z.strictObject({ logGroupName, logStreamName }),
  DeleteLogStream: z.strictObject({ logGroupName, logStreamName }),
  FilterLogEvents: z.strictObject({
    logGroupName,
    logStreamNames: z.array(logStreamName).min(1).max(100).optional(),
    filterPattern: z.string().max(1024, 'The filter must be at most 1,024 characters.').optional(),
    startTime: z.int().min(0).optional(),
    limit: z.int().min(1).max(10_000).optional(),
    nextToken: token,
  }),
  ListTagsForResource: z.strictObject({ resourceArn }),
  TagResource: z.strictObject({
    resourceArn,
    tags: z.record(z.string().min(1).max(128), z.string().max(256)),
  }),
  UntagResource: z.strictObject({
    resourceArn,
    tagKeys: z.array(z.string().min(1).max(128)).min(1).max(50),
  }),
};
export interface LogGroup {
  logGroupName: string;
  logGroupArn?: string;
  arn: string;
  creationTime?: number;
  retentionInDays?: number;
  storedBytes?: number;
}
export interface LogStream {
  logStreamName: string;
  creationTime?: number;
  lastEventTimestamp?: number;
}
export interface LogEvent {
  eventId: string;
  logStreamName: string;
  timestamp: number;
  message: string;
}
interface PagedLogs {
  nextToken?: string;
}
export interface LogsOutputs {
  DescribeLogGroups: PagedLogs & { logGroups?: LogGroup[] };
  DescribeLogStreams: PagedLogs & { logStreams?: LogStream[] };
  FilterLogEvents: PagedLogs & { events?: LogEvent[] };
  ListTagsForResource: { tags?: Record<string, string> };
}

/** Several services keep tags as an object instead of a list. */
export const tagRecord = (tags: Tag[]) =>
  Object.fromEntries(tags.map(({ Key, Value }) => [Key, Value]));
export const tagList = (tags: Record<string, string> | undefined): Tag[] =>
  Object.entries(tags ?? {}).map(([Key, Value]) => ({ Key, Value }));
