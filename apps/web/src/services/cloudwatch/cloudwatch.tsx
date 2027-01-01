import {
  cloudwatchInputs,
  comparisons,
  logsInputs,
  missingData,
  tagList,
  type CloudwatchOutputs,
  type LogGroup,
  type LogsOutputs,
  type LogStream,
  type Metric,
  type MetricAlarm,
  type Period,
} from '@awsome/shared';
import { serviceApi } from '../../aws.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';
import { MetricChart } from './MetricChart.tsx';

export const cloudwatch = serviceApi<CloudwatchOutputs>()({
  service: 'cloudwatch',
  inputs: cloudwatchInputs,
});
export const logs = serviceApi<LogsOutputs>()({
  service: 'logs',
  inputs: logsInputs,
  next: ['nextToken', 'nextToken'],
});

export const metricLabel = ({ MetricName, Dimensions = [] }: Metric) =>
  [MetricName, ...Dimensions.map(({ Name, Value }) => `${Name}=${Value}`)].join(', ');

export const stateText = { OK: 'OK', ALARM: 'In alarm', INSUFFICIENT_DATA: 'Insufficient data' };
/** "Average > 5 for 2 datapoints within 3 periods of 5 minutes" in the words AWS uses. */
export function describeCondition(alarm: MetricAlarm) {
  if (!alarm.ComparisonOperator) return 'Set by an expression';
  const minutes = ((alarm.EvaluationPeriods ?? 1) * (alarm.Period ?? 60)) / 60;
  const points = alarm.DatapointsToAlarm ?? alarm.EvaluationPeriods ?? 1;
  const comparison = comparisons[alarm.ComparisonOperator].toLowerCase();
  return `${alarm.MetricName} ${comparison} ${alarm.Threshold} for ${points} datapoint${points === 1 ? '' : 's'} within ${minutes} minute${minutes === 1 ? '' : 's'}`;
}

const toggle = (one: MetricAlarm | undefined, on: boolean) => ({
  text: on ? 'Enable alarm actions' : 'Disable alarm actions',
  disabled: !one || one.ActionsEnabled === on,
  dialog: (onClose: () => void) => (
    <cloudwatch.Confirm
      onClose={onClose}
      button={on ? 'Enable' : 'Disable'}
      title={`${on ? 'Enable' : 'Disable'} alarm actions?`}
      commands={[
        cloudwatch.command(on ? 'EnableAlarmActions' : 'DisableAlarmActions', {
          AlarmNames: [one!.AlarmName],
        }),
      ]}
      success={`Successfully ${on ? 'enabled' : 'disabled'} the alarm actions.`}
    >
      <b>{one!.AlarmName}</b>{' '}
      {on ? 'notifies its topics again' : 'keeps its state up to date, but notifies nobody'}.
    </cloudwatch.Confirm>
  ),
});

export const alarms: Kind<MetricAlarm> = {
  path: '/cloudwatch/alarms',
  title: 'Alarms',
  description: 'An alarm watches one metric and changes state when it crosses a threshold.',
  singular: 'alarm',
  plural: 'alarms',
  useRunner: cloudwatch.useRunner,
  // The emulator checks metrics about once a minute, and an open page should show it.
  useList: () =>
    cloudwatch.useAll('DescribeAlarms', {}, (page) => page.MetricAlarms, {
      poll: (all) => all.some(({ StateValue }) => StateValue === 'INSUFFICIENT_DATA'),
    }),
  keyOf: ({ AlarmName }) => AlarmName,
  arn: ({ AlarmArn }) => AlarmArn,
  create: { href: '/cloudwatch/create-alarm' },
  actions: (one) => [
    {
      text: 'Edit',
      disabled: !one,
      disabledReason:
        one && !one.MetricName ? 'Alarms on expressions cannot be edited here.' : undefined,
      href: one ? `${pathOf(alarms, one)}/edit` : '',
    },
    toggle(one, true),
    toggle(one, false),
  ],
  remove: ({ AlarmName }) => [
    {
      ...cloudwatch.command('DeleteAlarms', { AlarmNames: [AlarmName] }),
      text: `Delete alarm ${AlarmName}`,
    },
  ],
  columns: [
    { id: 'state', header: 'State', cell: ({ StateValue }) => <AlarmState value={StateValue} /> },
    {
      id: 'updated',
      header: 'Last state update',
      cell: ({ StateUpdatedTimestamp }) => formatDate(StateUpdatedTimestamp),
      sortingField: 'StateUpdatedTimestamp',
    },
    { id: 'condition', header: 'Conditions', cell: describeCondition },
    {
      id: 'actions',
      header: 'Actions',
      cell: ({ ActionsEnabled, AlarmActions = [], OKActions = [] }) =>
        AlarmActions.length + OKActions.length === 0
          ? 'No actions'
          : ActionsEnabled
            ? 'Actions enabled'
            : 'Actions disabled',
    },
  ],
  summary: (item) => [
    { label: 'State', value: <AlarmState value={item.StateValue} /> },
    { label: 'Threshold', value: describeCondition(item) },
    { label: 'Last change', value: formatDate(item.StateUpdatedTimestamp) },
    { label: 'Namespace', value: item.Namespace },
    { label: 'Metric name', value: item.MetricName },
    { label: 'Statistic', value: item.Statistic ?? '-' },
    {
      label: 'Dimensions',
      value: item.Dimensions?.map(({ Name, Value }) => `${Name}=${Value}`).join(', ') || '-',
    },
    { label: 'Period', value: item.Period ? `${item.Period / 60} minutes` : '-' },
    {
      label: 'Missing data treatment',
      value: item.TreatMissingData ? missingData[item.TreatMissingData] : '-',
    },
    { label: 'Description', value: item.AlarmDescription || '-' },
    { label: 'State reason', value: item.StateReason ?? '-' },
  ],
  tabs: (item) => [
    {
      id: 'graph',
      label: 'Graph',
      content: item.MetricName ? (
        <MetricChart
          metrics={[item]}
          stat={item.Statistic ?? 'Average'}
          period={(item.Period ?? 300) as Period}
          hours={3}
          {...(item.Threshold !== undefined && { threshold: item.Threshold })}
        />
      ) : (
        'This alarm watches an expression, which AWSome cannot draw.'
      ),
    },
    {
      id: 'actions',
      label: 'Actions',
      content: (
        <Settings
          title="Actions"
          items={[
            { label: 'In alarm', value: item.AlarmActions?.join(', ') || '-' },
            { label: 'OK', value: item.OKActions?.join(', ') || '-' },
            { label: 'Insufficient data', value: item.InsufficientDataActions?.join(', ') || '-' },
          ]}
        />
      ),
    },
    { id: 'history', label: 'History', content: <History name={item.AlarmName} /> },
  ],
};
const AlarmState = ({ value }: { value: MetricAlarm['StateValue'] }) => (
  <State as={value}>{stateText[value]}</State>
);

function History({ name }: { name: string }) {
  const query = cloudwatch.useAll(
    'DescribeAlarmHistory',
    { AlarmName: name },
    (page) => page.AlarmHistoryItems,
  );
  return (
    <ResourceTable
      id="cloudwatch.history"
      title="History"
      singular="change"
      plural="changes"
      query={query}
      keyOf={({ Timestamp, HistorySummary }) => `${Timestamp}${HistorySummary}`}
      nameOf={({ HistorySummary }) => HistorySummary}
      columns={[
        { id: 'date', header: 'Date', cell: ({ Timestamp }) => formatDate(Timestamp) },
        { id: 'type', header: 'Type', cell: ({ HistoryItemType }) => HistoryItemType },
        { id: 'text', header: 'Description', cell: ({ HistorySummary }) => HistorySummary },
      ]}
    />
  );
}

export const retentionText = (days: number | undefined) =>
  days === undefined
    ? 'Never expire'
    : days >= 365 && days % 365 === 0
      ? `${days / 365} year${days === 365 ? '' : 's'}`
      : `${days} day${days === 1 ? '' : 's'}`;

/** The list gives this ARN with ":*" at the end, which the tag operations refuse. */
export const logGroupArn = (group: LogGroup) => group.logGroupArn ?? group.arn.replace(/:\*$/, '');

export const logGroups: Kind<LogGroup> = {
  path: '/cloudwatch/log-groups',
  title: 'Log groups',
  description: 'A log group holds the log streams of one source, such as a Lambda function.',
  singular: 'log group',
  plural: 'log groups',
  useRunner: logs.useRunner,
  useList: () => logs.useAll('DescribeLogGroups', {}, (page) => page.logGroups),
  keyOf: ({ logGroupName }) => logGroupName,
  arn: logGroupArn,
  create: { href: '/cloudwatch/create-log-group' },
  pages: [
    ['Edit retention setting', 'retention'],
    ['Create log stream', 'create-stream'],
    ['Search log group', 'events'],
    ['Manage tags', 'tags'],
  ],
  remove: ({ logGroupName }) => [
    {
      ...logs.command('DeleteLogGroup', { logGroupName }),
      text: `Delete log group ${logGroupName} with all its log events`,
    },
  ],
  columns: [
    {
      id: 'retention',
      header: 'Retention',
      cell: ({ retentionInDays }) => retentionText(retentionInDays),
      sortingField: 'retentionInDays',
    },
    {
      id: 'size',
      header: 'Stored bytes',
      cell: ({ storedBytes }) => formatBytes(storedBytes),
      sortingField: 'storedBytes',
    },
    {
      id: 'created',
      header: 'Creation time',
      cell: ({ creationTime }) => formatDate(creationTime),
      sortingField: 'creationTime',
    },
  ],
  summary: (item) => [
    { label: 'Retention', value: retentionText(item.retentionInDays) },
    { label: 'Stored bytes', value: formatBytes(item.storedBytes) },
    { label: 'Creation time', value: formatDate(item.creationTime) },
  ],
  tabs: (item) => [
    { id: 'streams', label: 'Log streams', content: <Streams group={item} /> },
    { id: 'tags', label: 'Tags', content: <LogTags group={item} /> },
  ],
};

export const useLogTags = (group: LogGroup) =>
  logs.useCall('ListTagsForResource', { resourceArn: logGroupArn(group) });
const LogTags = ({ group }: { group: LogGroup }) => (
  <Load query={useLogTags(group)} what="tags">
    {({ tags }) => tagsTab(tagList(tags), pathOf(logGroups, group)).content}
  </Load>
);

function Streams({ group }: { group: LogGroup }) {
  const { logGroupName } = group;
  const path = pathOf(logGroups, group);
  const query = logs.useAll(
    'DescribeLogStreams',
    { logGroupName, orderBy: 'LastEventTime', descending: true },
    (page) => page.logStreams,
  );
  return (
    <ResourceTable<LogStream>
      id="cloudwatch.streams"
      title="Log streams"
      singular="log stream"
      plural="log streams"
      query={query}
      selection="multi"
      unsorted
      keyOf={({ logStreamName }) => logStreamName}
      nameOf={({ logStreamName }) => logStreamName}
      actions={(selected) => (
        <>
          <logs.Confirm
            button="Delete"
            disabled={!selected.length}
            title="Delete log streams?"
            commands={selected.map(({ logStreamName }) =>
              logs.command('DeleteLogStream', { logGroupName, logStreamName }),
            )}
            success="Successfully deleted."
          >
            All events in <b>{selected.map(({ logStreamName }) => logStreamName).join(', ')}</b> are
            deleted. This cannot be undone.
          </logs.Confirm>
          <EditButton href={`${path}/create-stream`}>Create log stream</EditButton>
          <EditButton href={`${path}/events`}>Search log group</EditButton>
        </>
      )}
      columns={[
        {
          id: 'name',
          header: 'Log stream',
          cell: ({ logStreamName }) => (
            <PageLink href={`${path}/streams/${encodeURIComponent(logStreamName)}`}>
              {logStreamName}
            </PageLink>
          ),
          sortingField: 'logStreamName',
        },
        {
          id: 'last',
          header: 'Last event time',
          cell: ({ lastEventTimestamp }) => formatDate(lastEventTimestamp),
          sortingField: 'lastEventTimestamp',
        },
      ]}
    />
  );
}
