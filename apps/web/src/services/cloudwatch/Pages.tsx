import {
  comparisons,
  missingData,
  periods,
  retentionDays,
  statistics,
  tagList,
  tagRecord,
  type LogEvent,
  type LogGroup,
  type Metric,
  type MetricAlarm,
  type Period,
  type Statistic,
} from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { MultiField, SelectField, Stack, TextField, toNumber, useTags } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { useTopicOptions } from '../targets.ts';
import {
  alarms,
  cloudwatch,
  logGroupArn,
  logGroups,
  logs,
  metricLabel,
  retentionText,
  useLogTags,
} from './cloudwatch.tsx';
import { MetricChart } from './MetricChart.tsx';

const periodText = (seconds: number) =>
  seconds < 3600
    ? `${seconds / 60} minute${seconds === 60 ? '' : 's'}`
    : seconds < 86_400
      ? `${seconds / 3600} hour${seconds === 3600 ? '' : 's'}`
      : '1 day';
const periodOptions = periods.map((value) => ({ value: String(value), label: periodText(value) }));
const ranges = [1, 3, 12, 24, 168].map((hours) => ({
  value: String(hours),
  label: hours === 168 ? 'Last week' : hours === 1 ? 'Last hour' : `Last ${hours} hours`,
}));
const statisticOptions = statistics.map((value) => ({
  value,
  label: value === 'SampleCount' ? 'Sample count' : value,
}));
const keyOf = (metric: Metric) => `${metric.Namespace}: ${metricLabel(metric)}`;
const useMetrics = () => cloudwatch.useAll('ListMetrics', {}, (page) => page.Metrics);

export function Metrics() {
  const navigate = useNavigate();
  const metrics = useMetrics();
  const [chosen, setChosen] = useState<string[]>([]);
  const [stat, setStat] = useState<Statistic>('Average');
  const [period, setPeriod] = useState('300');
  const [hours, setHours] = useState('3');
  const shown = (metrics.data ?? []).filter((metric) => chosen.includes(keyOf(metric)));
  return (
    <SpaceBetween size="l">
      <Header variant="h1" description="Numbers that services and your own code report over time.">
        Metrics
      </Header>
      <Container header={<Header variant="h2">Graph</Header>}>
        <Stack>
          <SpaceBetween direction="horizontal" size="m">
            <SelectField
              title="Statistic"
              options={statisticOptions}
              value={stat}
              onChange={setStat}
            />
            <SelectField
              title="Period"
              options={periodOptions}
              value={period}
              onChange={setPeriod}
            />
            <SelectField title="Time range" options={ranges} value={hours} onChange={setHours} />
          </SpaceBetween>
          <MetricChart
            key={`${stat}${period}${hours}`}
            metrics={shown.slice(0, 10)}
            stat={stat}
            period={Number(period) as Period}
            hours={Number(hours)}
          />
        </Stack>
      </Container>
      <ResourceTable
        id="cloudwatch.metrics"
        title="Browse"
        description="Choose up to 10 metrics to draw them."
        singular="metric"
        plural="metrics"
        query={metrics}
        selection="multi"
        chosen={chosen}
        onChosen={setChosen}
        keyOf={keyOf}
        nameOf={keyOf}
        actions={(selected) => (
          <Button
            disabled={selected.length !== 1}
            onClick={() =>
              void navigate(
                `/cloudwatch/create-alarm?metric=${encodeURIComponent(keyOf(selected[0]!))}`,
              )
            }
          >
            Create alarm
          </Button>
        )}
        columns={[
          { id: 'name', header: 'Metric name', cell: metricLabel, sortingField: 'MetricName' },
          {
            id: 'namespace',
            header: 'Namespace',
            cell: ({ Namespace }) => Namespace,
            sortingField: 'Namespace',
          },
        ]}
      />
    </SpaceBetween>
  );
}

export function CreateAlarm() {
  const wanted = useSearchParams()[0].get('metric');
  return (
    <Load query={useMetrics()} what="metrics">
      {(metrics) => {
        const metric = metrics.find((one) => keyOf(one) === wanted);
        return <AlarmForm metrics={metrics} {...(metric && { metric })} />;
      }}
    </Load>
  );
}
export const EditAlarm = () => (
  <KindEdit kind={alarms}>
    {(alarm) => <AlarmForm metrics={[alarm]} metric={alarm} alarm={alarm} />}
  </KindEdit>
);
interface AlarmProps {
  metrics: Metric[];
  metric?: Metric;
  alarm?: MetricAlarm;
}
function AlarmForm({ metrics, metric: first, alarm }: AlarmProps) {
  const [key, setKey] = useState(first ? keyOf(first) : '');
  const metric = metrics.find((one) => keyOf(one) === key);
  const [stat, setStat] = useState<Statistic>(alarm?.Statistic ?? 'Average');
  const [period, setPeriod] = useState(String(alarm?.Period ?? 300));
  const [comparison, setComparison] = useState<keyof typeof comparisons>(
    alarm?.ComparisonOperator ?? 'GreaterThanThreshold',
  );
  const [threshold, setThreshold] = useState(String(alarm?.Threshold ?? ''));
  const [points, setPoints] = useState(String(alarm?.DatapointsToAlarm ?? 1));
  const [evaluated, setEvaluated] = useState(String(alarm?.EvaluationPeriods ?? 1));
  const [missing, setMissing] = useState<keyof typeof missingData>(
    alarm?.TreatMissingData ?? 'missing',
  );
  const [name, setName] = useState(alarm?.AlarmName ?? '');
  const [description, setDescription] = useState(alarm?.AlarmDescription ?? '');
  const [actions, setActions] = useState<Actions>({
    AlarmActions: alarm?.AlarmActions ?? [],
    OKActions: alarm?.OKActions ?? [],
    InsufficientDataActions: alarm?.InsufficientDataActions ?? [],
  });
  const limit = toNumber(threshold);
  return (
    <cloudwatch.Form
      title={alarm ? 'Edit alarm' : 'Create alarm'}
      {...(alarm && { description: alarm.AlarmName })}
      submitText={alarm ? 'Update alarm' : 'Create alarm'}
      commands={
        metric
          ? [
              cloudwatch.command('PutMetricAlarm', {
                AlarmName: name,
                ...(description && { AlarmDescription: description }),
                // Saving replaces the whole alarm, so what this form does not show is sent again.
                ...(alarm?.ActionsEnabled !== undefined && {
                  ActionsEnabled: alarm.ActionsEnabled,
                }),
                ...actions,
                Namespace: metric.Namespace,
                MetricName: metric.MetricName,
                ...(metric.Dimensions?.length && { Dimensions: metric.Dimensions }),
                Statistic: stat,
                Period: Number(period) as Period,
                EvaluationPeriods: toNumber(evaluated),
                DatapointsToAlarm: toNumber(points),
                Threshold: limit,
                ComparisonOperator: comparison,
                TreatMissingData: missing,
              }),
            ]
          : 'Choose a metric.'
      }
      success={`Successfully ${alarm ? 'updated' : 'created'} alarm ${name}.`}
      returnTo="/cloudwatch/alarms"
      resultPath={() => `/cloudwatch/alarms/${encodeURIComponent(name)}`}
    >
      {(error, field) => (
        <Stack>
          <Header variant="h2">Metric</Header>
          {alarm ? (
            <FormField label="Metric">{key}</FormField>
          ) : (
            <SelectField
              title="Metric"
              options={metrics.map((one) => ({
                value: keyOf(one),
                label: metricLabel(one),
                description: one.Namespace,
              }))}
              query={{ isPending: false, error: null }}
              value={key}
              onChange={setKey}
              placeholder="Choose a metric"
              empty="No metrics. Something has to report one first."
              error={metric ? undefined : error}
            />
          )}
          {metric && (
            <MetricChart
              key={`${key}${stat}${period}`}
              metrics={[metric]}
              stat={stat}
              period={Number(period) as Period}
              hours={3}
              {...(!Number.isNaN(limit) && { threshold: limit })}
            />
          )}
          <SelectField
            title="Statistic"
            options={statisticOptions}
            value={stat}
            onChange={setStat}
          />
          <SelectField title="Period" options={periodOptions} value={period} onChange={setPeriod} />
          <Header variant="h2">Conditions</Header>
          <SelectField
            title="Whenever the metric is"
            options={Object.entries(comparisons).map(([value, label]) => ({
              value: value as keyof typeof comparisons,
              label,
            }))}
            value={comparison}
            onChange={setComparison}
          />
          <TextField
            title="Threshold value"
            number
            value={threshold}
            onChange={setThreshold}
            error={field === 'Threshold' ? error : undefined}
          />
          <TextField
            title="Datapoints to alarm"
            number
            value={points}
            onChange={setPoints}
            constraint="How many of the periods below must cross the threshold."
            error={field === 'DatapointsToAlarm' ? error : undefined}
          />
          <TextField
            title="Evaluation periods"
            number
            value={evaluated}
            onChange={setEvaluated}
            error={field === 'EvaluationPeriods' ? error : undefined}
          />
          <SelectField
            title="Missing data treatment"
            options={Object.entries(missingData).map(([value, label]) => ({
              value: value as keyof typeof missingData,
              label,
            }))}
            value={missing}
            onChange={setMissing}
          />
          <ActionFields actions={actions} onChange={setActions} />
          <Header variant="h2">Name and description</Header>
          {!alarm && (
            <TextField
              title="Alarm name"
              value={name}
              onChange={setName}
              error={field === 'AlarmName' ? error : undefined}
            />
          )}
          <TextField
            title="Alarm description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'AlarmDescription' ? error : undefined}
          />
        </Stack>
      )}
    </cloudwatch.Form>
  );
}

const actionTitles = {
  AlarmActions: 'In alarm',
  OKActions: 'OK',
  InsufficientDataActions: 'Insufficient data',
} as const;
type Actions = Record<keyof typeof actionTitles, string[]>;
/** The topics that hear about each state. */
function ActionFields({
  actions,
  onChange,
}: {
  actions: Actions;
  onChange: (actions: Actions) => void;
}) {
  const topics = useTopicOptions();
  return (
    <>
      <Header variant="h2" description="SNS topics that get a message when the state changes.">
        Notification
      </Header>
      {(Object.keys(actionTitles) as (keyof Actions)[]).map((name) => {
        // Actions that are not topics, such as of Auto Scaling, stay in the list and can be kept.
        const others = actions[name].filter(
          (arn) => !topics.options.some(({ value }) => value === arn),
        );
        return (
          <MultiField
            key={name}
            title={`${actionTitles[name]} - optional`}
            query={topics}
            options={[...topics.options, ...others.map((value) => ({ value }))]}
            value={actions[name]}
            onChange={(chosen) => onChange({ ...actions, [name]: chosen })}
            placeholder="Choose topics"
            empty="No topics"
          />
        );
      })}
    </>
  );
}

const retentionOptions = [
  { value: 'never', label: 'Never expire' },
  ...retentionDays.map((days) => ({ value: String(days), label: retentionText(days) })),
];
type Days = (typeof retentionDays)[number];

export function CreateLogGroup() {
  const [name, setName] = useState('');
  const [days, setDays] = useState('never');
  const { tags, field: tagsField } = useTags();
  return (
    <logs.Form
      title="Create log group"
      submitText="Create"
      commands={[
        logs.command('CreateLogGroup', {
          logGroupName: name,
          ...(tags.length && { tags: tagRecord(tags) }),
        }),
        ...(days === 'never'
          ? []
          : [
              logs.command('PutRetentionPolicy', {
                logGroupName: name,
                retentionInDays: Number(days) as Days,
              }),
            ]),
      ]}
      success={`Successfully created log group ${name}.`}
      returnTo="/cloudwatch/log-groups"
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Log group name"
            value={name}
            onChange={setName}
            constraint="It cannot be changed later."
            error={field === 'logGroupName' ? error : undefined}
          />
          <SelectField
            title="Retention setting"
            options={retentionOptions}
            value={days}
            onChange={setDays}
          />
          {tagsField(field === 'tags' ? error : undefined)}
        </Stack>
      )}
    </logs.Form>
  );
}

export const EditRetention = () => (
  <KindEdit kind={logGroups}>
    {(group, returnTo) => <RetentionForm group={group} returnTo={returnTo} />}
  </KindEdit>
);
interface GroupProps {
  group: LogGroup;
  returnTo: string;
}
function RetentionForm({ group, returnTo }: GroupProps) {
  const { logGroupName } = group;
  const before = String(group.retentionInDays ?? 'never');
  const [days, setDays] = useState(before);
  return (
    <logs.Form
      title="Edit retention setting"
      description={`For log group ${logGroupName}. Older events are deleted.`}
      commands={
        days === before
          ? 'Nothing has changed.'
          : days === 'never'
            ? [logs.command('DeleteRetentionPolicy', { logGroupName })]
            : [
                logs.command('PutRetentionPolicy', {
                  logGroupName,
                  retentionInDays: Number(days) as Days,
                }),
              ]
      }
      success="Successfully edited the retention setting."
      returnTo={returnTo}
    >
      {(error) => (
        <SelectField
          title="Expire events after"
          options={retentionOptions}
          value={days}
          onChange={setDays}
          error={error}
        />
      )}
    </logs.Form>
  );
}

export const CreateStream = () => (
  <KindEdit kind={logGroups}>
    {(group, returnTo) => <StreamForm group={group} returnTo={returnTo} />}
  </KindEdit>
);
function StreamForm({ group, returnTo }: GroupProps) {
  const [name, setName] = useState('');
  return (
    <logs.Form
      title="Create log stream"
      description={`In log group ${group.logGroupName}`}
      submitText="Create"
      commands={[
        logs.command('CreateLogStream', { logGroupName: group.logGroupName, logStreamName: name }),
      ]}
      success={`Successfully created log stream ${name}.`}
      returnTo={returnTo}
    >
      {(error) => (
        <TextField title="Log stream name" value={name} onChange={setName} error={error} />
      )}
    </logs.Form>
  );
}

export const LogGroupTags = () => (
  <KindEdit kind={logGroups}>
    {(group, returnTo) => <LogTagsForm group={group} returnTo={returnTo} />}
  </KindEdit>
);
function LogTagsForm({ group, returnTo }: GroupProps) {
  const runner = logs.useRunner();
  const resourceArn = logGroupArn(group);
  return (
    <Load query={useLogTags(group)} what="tags" fresh>
      {({ tags }) => (
        <TagsForm
          runner={runner}
          name={group.logGroupName}
          tags={tagList(tags)}
          returnTo={returnTo}
          save={(changed, tagKeys) => [
            ...(tagKeys.length ? [logs.command('UntagResource', { resourceArn, tagKeys })] : []),
            ...(changed.length
              ? [logs.command('TagResource', { resourceArn, tags: tagRecord(changed) })]
              : []),
          ]}
        />
      )}
    </Load>
  );
}

const since = [
  { value: '0', label: 'All' },
  { value: '1', label: 'Last hour' },
  { value: '12', label: 'Last 12 hours' },
  { value: '24', label: 'Last day' },
  { value: '168', label: 'Last week' },
];
/** The events of one stream, or of the whole group when the address names none. */
export const LogEvents = () => (
  <KindEdit kind={logGroups}>{(group) => <Events group={group} />}</KindEdit>
);
function Events({ group }: { group: LogGroup }) {
  const { stream } = useParams();
  const [typed, setTyped] = useState('');
  const [pattern, setPattern] = useState('');
  const [range, setRange] = useState({ hours: '0', start: 0 });
  const [live, setLive] = useState(false);
  const query = logs.useAll(
    'FilterLogEvents',
    {
      logGroupName: group.logGroupName,
      ...(stream && { logStreamNames: [stream] }),
      ...(pattern && { filterPattern: pattern }),
      ...(range.start && { startTime: range.start }),
    },
    (page) => page.events,
    { poll: () => live },
  );
  return (
    <ResourceTable<LogEvent>
      id="cloudwatch.events"
      fullPage
      unsorted
      title="Log events"
      description={stream ? `${stream}, in ${group.logGroupName}` : group.logGroupName}
      singular="log event"
      plural="log events"
      query={query}
      keyOf={({ eventId }) => eventId}
      nameOf={({ message }) => message}
      filters={
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setPattern(typed);
          }}
        >
          <SpaceBetween direction="horizontal" size="xs">
            <Input
              ariaLabel="Filter pattern"
              placeholder="Filter pattern, such as ERROR"
              value={typed}
              onChange={({ detail }) => setTyped(detail.value)}
            />
            <Button>Apply</Button>
          </SpaceBetween>
        </form>
      }
      actions={() => (
        <>
          <SpaceBetween direction="horizontal" size="xs">
            {since.map(({ value, label }) => (
              <Button
                key={value}
                variant={range.hours === value ? 'primary' : 'normal'}
                onClick={() =>
                  setRange({
                    hours: value,
                    start: value === '0' ? 0 : Date.now() - Number(value) * 3_600_000,
                  })
                }
              >
                {label}
              </Button>
            ))}
          </SpaceBetween>
          <Button onClick={() => setLive(!live)}>{live ? 'Stop tailing' : 'Start tailing'}</Button>
        </>
      )}
      columns={[
        {
          id: 'time',
          header: 'Timestamp',
          cell: ({ timestamp }) => formatDate(timestamp),
          sortingField: 'timestamp',
        },
        {
          id: 'message',
          header: 'Message',
          cell: ({ message }) => (
            <code style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {message.trimEnd()}
            </code>
          ),
        },
        ...(stream
          ? []
          : [
              {
                id: 'stream',
                header: 'Log stream name',
                cell: ({ logStreamName }: LogEvent) => logStreamName,
              },
            ]),
      ]}
    />
  );
}
