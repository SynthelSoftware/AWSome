import {
  autoscalingInputs,
  ec2Inputs,
  fromBase64,
  metricTypes,
  type AutoScalingGroup,
  type AutoscalingOutputs,
  type Ec2Outputs,
  type LaunchTemplate,
  type LaunchTemplateVersion,
  type ScalingActivity,
  type ScalingPolicy,
} from '@awsome/shared';
import { useState } from 'react';
import { serviceApi } from '../../aws.tsx';
import { LinkButton, SelectField } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { tagsTab } from '../../Detail.tsx';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';
import { TargetGroupLink } from '../elb/elb.tsx';
import { ResourceLink } from '../vpc/parts.tsx';

export const scaling = serviceApi<AutoscalingOutputs>()({
  service: 'autoscaling',
  inputs: autoscalingInputs,
});
/** Launch templates belong to EC2. */
export const templates = serviceApi<Ec2Outputs>()({ service: 'ec2', inputs: ec2Inputs });

export const subnetsOf = ({ VPCZoneIdentifier }: AutoScalingGroup) =>
  VPCZoneIdentifier?.split(',').filter(Boolean) ?? [];
/** Instances still have to start or stop, or the group itself is going away. */
const changing = (group: AutoScalingGroup) =>
  Boolean(group.Status) ||
  (group.Instances ?? []).length !== group.DesiredCapacity ||
  (group.Instances ?? []).some(({ LifecycleState }) => LifecycleState !== 'InService');

export const groups: Kind<AutoScalingGroup> = {
  path: '/autoscaling/groups',
  title: 'Auto Scaling groups',
  description: 'A group keeps the number of instances you ask for, and replaces unhealthy ones.',
  singular: 'Auto Scaling group',
  plural: 'Auto Scaling groups',
  useRunner: scaling.useRunner,
  useList: () =>
    scaling.useAll('DescribeAutoScalingGroups', {}, (page) => page.AutoScalingGroups, {
      poll: (all) => all.some(changing),
    }),
  keyOf: ({ AutoScalingGroupName }) => AutoScalingGroupName,
  arn: ({ AutoScalingGroupARN }) => AutoScalingGroupARN,
  create: { href: '/autoscaling/create-group' },
  pages: [
    ['Edit', 'edit'],
    ['Create scaling policy', 'create-policy'],
    ['Manage tags', 'tags'],
  ],
  whyNotDelete: ({ Status }) => (Status ? 'The group is already being deleted.' : undefined),
  remove: ({ AutoScalingGroupName, Instances = [] }) => [
    {
      ...scaling.command('DeleteAutoScalingGroup', { AutoScalingGroupName, ForceDelete: true }),
      text: `Delete Auto Scaling group ${AutoScalingGroupName} and terminate its ${Instances.length} instances`,
    },
  ],
  columns: [
    {
      id: 'template',
      header: 'Launch template',
      cell: ({ LaunchTemplate: template }) => template?.LaunchTemplateName ?? '-',
    },
    {
      id: 'instances',
      header: 'Instances',
      cell: ({ Instances = [] }) => Instances.length,
    },
    {
      id: 'status',
      header: 'Status',
      cell: (group) =>
        group.Status ? (
          <State>{group.Status}</State>
        ) : changing(group) ? (
          <State>Updating</State>
        ) : (
          '-'
        ),
    },
    {
      id: 'desired',
      header: 'Desired capacity',
      cell: ({ DesiredCapacity }) => DesiredCapacity,
      sortingField: 'DesiredCapacity',
    },
    { id: 'min', header: 'Min', cell: ({ MinSize }) => MinSize },
    { id: 'max', header: 'Max', cell: ({ MaxSize }) => MaxSize },
    {
      id: 'zones',
      header: 'Availability Zones',
      cell: ({ AvailabilityZones = [] }) => AvailabilityZones.join(', '),
    },
  ],
  summary: (item) => [
    { label: 'Desired capacity', value: item.DesiredCapacity },
    { label: 'Scaling limits (Min - Max)', value: `${item.MinSize} - ${item.MaxSize}` },
    {
      label: 'Status',
      value: <State>{item.Status ?? (changing(item) ? 'Updating' : 'Active')}</State>,
    },
    { label: 'Date created', value: formatDate(item.CreatedTime) },
  ],
  tabs: (item) => [
    {
      id: 'configuration',
      label: 'Configuration',
      content: (
        <Settings
          title="Configuration"
          edit={`${pathOf(groups, item)}/edit`}
          items={[
            {
              label: 'Launch template',
              value: item.LaunchTemplate ? (
                <PageLink
                  href={`/autoscaling/launch-templates/${item.LaunchTemplate.LaunchTemplateId}`}
                >
                  {item.LaunchTemplate.LaunchTemplateName ?? item.LaunchTemplate.LaunchTemplateId}
                </PageLink>
              ) : (
                '-'
              ),
            },
            {
              label: 'Version',
              value: item.LaunchTemplate?.Version?.replace('$', '') ?? '-',
            },
            {
              label: 'Subnets',
              value: subnetsOf(item).map((id) => (
                <div key={id}>
                  <ResourceLink kind="subnet" id={id} />
                </div>
              )),
            },
            {
              label: 'Load balancer target groups',
              value: item.TargetGroupARNs?.length
                ? item.TargetGroupARNs.map((arn) => (
                    <div key={arn}>
                      <TargetGroupLink arn={arn} />
                    </div>
                  ))
                : '-',
            },
            {
              label: 'Health check type',
              value: item.HealthCheckType === 'ELB' ? 'EC2, ELB' : 'EC2',
            },
            {
              label: 'Health check grace period',
              value: `${item.HealthCheckGracePeriod ?? 0} seconds`,
            },
          ]}
        />
      ),
    },
    {
      id: 'scaling',
      label: 'Automatic scaling',
      content: <Policies item={item} />,
    },
    {
      id: 'instances',
      label: 'Instance management',
      content: <Instances item={item} />,
    },
    { id: 'activity', label: 'Activity', content: <Activity item={item} /> },
    tagsTab(item.Tags, pathOf(groups, item)),
  ],
};

function Instances({ item }: { item: AutoScalingGroup }) {
  const list = groups.useList();
  const query = { ...list, data: item.Instances ?? [] } as typeof list & {
    data: NonNullable<AutoScalingGroup['Instances']>;
  };
  return (
    <ResourceTable
      id="autoscaling.instances"
      title="Instances"
      singular="instance"
      plural="instances"
      query={query as never}
      keyOf={(one: NonNullable<AutoScalingGroup['Instances']>[number]) => one.InstanceId}
      nameOf={({ InstanceId }) => InstanceId}
      columns={[
        {
          id: 'id',
          header: 'Instance ID',
          cell: ({ InstanceId }) => <ResourceLink kind="instance" id={InstanceId} />,
        },
        {
          id: 'lifecycle',
          header: 'Lifecycle',
          cell: ({ LifecycleState }) => <State>{LifecycleState}</State>,
        },
        { id: 'type', header: 'Instance type', cell: ({ InstanceType }) => InstanceType ?? '-' },
        {
          id: 'zone',
          header: 'Availability Zone',
          cell: ({ AvailabilityZone }) => AvailabilityZone,
        },
        {
          id: 'health',
          header: 'Health status',
          cell: ({ HealthStatus }) => <State>{HealthStatus}</State>,
        },
      ]}
    />
  );
}

function Policies({ item }: { item: AutoScalingGroup }) {
  const { AutoScalingGroupName } = item;
  const query = scaling.useAll(
    'DescribePolicies',
    { AutoScalingGroupName },
    (page) => page.ScalingPolicies,
  );
  return (
    <ResourceTable<ScalingPolicy>
      id="autoscaling.policies"
      title="Dynamic scaling policies"
      description="AWS changes the capacity to keep the metric near the target. AWSome has not seen the emulator do this."
      singular="scaling policy"
      plural="scaling policies"
      query={query}
      selection="single"
      keyOf={({ PolicyName }) => PolicyName}
      nameOf={({ PolicyName }) => PolicyName}
      actions={([policy]) => (
        <>
          <scaling.Confirm
            button="Delete"
            disabled={!policy}
            title="Delete scaling policy?"
            commands={
              policy
                ? [
                    scaling.command('DeletePolicy', {
                      AutoScalingGroupName,
                      PolicyName: policy.PolicyName,
                    }),
                  ]
                : []
            }
            success="Successfully deleted the scaling policy."
          >
            The group no longer follows <b>{policy?.PolicyName}</b>. Its capacity stays as it is.
          </scaling.Confirm>
          <LinkButton href={`${pathOf(groups, item)}/create-policy`}>
            Create dynamic scaling policy
          </LinkButton>
        </>
      )}
      columns={[
        { id: 'name', header: 'Name', cell: ({ PolicyName }) => PolicyName },
        { id: 'type', header: 'Policy type', cell: ({ PolicyType }) => PolicyType ?? '-' },
        {
          id: 'target',
          header: 'Execute policy when',
          cell: ({ TargetTrackingConfiguration: target }) => {
            const metric = target?.PredefinedMetricSpecification?.PredefinedMetricType;
            return metric
              ? `As required to maintain ${metricTypes[metric as keyof typeof metricTypes] ?? metric} at ${target?.TargetValue}`
              : '-';
          },
        },
        {
          id: 'in',
          header: 'Scale in',
          cell: ({ TargetTrackingConfiguration: target }) =>
            target?.DisableScaleIn ? 'Disabled' : 'Enabled',
        },
      ]}
    />
  );
}

function Activity({ item }: { item: AutoScalingGroup }) {
  const query = scaling.useAll(
    'DescribeScalingActivities',
    { AutoScalingGroupName: item.AutoScalingGroupName },
    (page) => page.Activities,
    { poll: () => changing(item) },
  );
  return (
    <ResourceTable<ScalingActivity>
      id="autoscaling.activity"
      title="Activity history"
      singular="activity"
      plural="activities"
      query={query}
      keyOf={({ ActivityId }) => ActivityId}
      nameOf={({ Description }) => Description ?? ''}
      columns={[
        { id: 'status', header: 'Status', cell: ({ StatusCode }) => <State>{StatusCode}</State> },
        { id: 'description', header: 'Description', cell: ({ Description }) => Description ?? '-' },
        { id: 'cause', header: 'Cause', cell: ({ Cause }) => Cause },
        {
          id: 'start',
          header: 'Start time',
          cell: ({ StartTime }) => formatDate(StartTime),
          sortingField: 'StartTime',
        },
      ]}
    />
  );
}

export const launchTemplates: Kind<LaunchTemplate> = {
  path: '/autoscaling/launch-templates',
  title: 'Launch templates',
  description: 'A launch template stores how instances start, in numbered versions.',
  singular: 'launch template',
  plural: 'launch templates',
  useRunner: templates.useRunner,
  useList: () => templates.useAll('DescribeLaunchTemplates', {}, (page) => page.LaunchTemplates),
  keyOf: ({ LaunchTemplateId }) => LaunchTemplateId,
  nameOf: ({ LaunchTemplateName }) => LaunchTemplateName,
  create: { href: '/autoscaling/create-launch-template' },
  pages: [['Modify template (Create new version)', 'create-version']],
  actions: (one) => [
    {
      text: 'Create Auto Scaling group',
      disabled: !one,
      href: one ? `/autoscaling/create-group?template=${one.LaunchTemplateId}` : '',
    },
  ],
  remove: ({ LaunchTemplateId, LaunchTemplateName }) => [
    {
      ...templates.command('DeleteLaunchTemplate', { LaunchTemplateId }),
      text: `Delete launch template ${LaunchTemplateName} and all its versions`,
    },
  ],
  columns: [
    { id: 'id', header: 'Launch template ID', cell: ({ LaunchTemplateId }) => LaunchTemplateId },
    {
      id: 'default',
      header: 'Default version',
      cell: ({ DefaultVersionNumber }) => DefaultVersionNumber,
    },
    {
      id: 'latest',
      header: 'Latest version',
      cell: ({ LatestVersionNumber }) => LatestVersionNumber,
    },
    {
      id: 'created',
      header: 'Create time',
      cell: ({ CreateTime }) => formatDate(CreateTime),
      sortingField: 'CreateTime',
    },
  ],
  summary: (item) => [
    { label: 'Launch template ID', value: item.LaunchTemplateId },
    { label: 'Default version', value: item.DefaultVersionNumber },
    { label: 'Latest version', value: item.LatestVersionNumber },
  ],
  tabs: (item) => [{ id: 'versions', label: 'Details', content: <Version item={item} /> }],
};

export const useVersions = (LaunchTemplateId: string, enabled = true) =>
  templates.useAll(
    'DescribeLaunchTemplateVersions',
    { LaunchTemplateId },
    (page) => page.LaunchTemplateVersions,
    { enabled },
  );

/** One version at a time, with a selector, as in the AWS console. */
function Version({ item }: { item: LaunchTemplate }) {
  const { LaunchTemplateId } = item;
  const [chosen, setChosen] = useState('');
  return (
    <Load query={useVersions(LaunchTemplateId)} what="versions">
      {(versions: LaunchTemplateVersion[]) => {
        const sorted = [...versions].sort((a, b) => b.VersionNumber - a.VersionNumber);
        const shown =
          sorted.find(({ VersionNumber }) => String(VersionNumber) === chosen) ?? sorted[0];
        if (!shown) return 'No versions.';
        const { LaunchTemplateData: data } = shown;
        return (
          <Settings
            title="Launch template version details"
            actions={
              <templates.Confirm
                button="Set default version"
                disabled={shown.DefaultVersion}
                title="Set default version?"
                commands={[
                  templates.command('ModifyLaunchTemplate', {
                    LaunchTemplateId,
                    DefaultVersion: String(shown.VersionNumber),
                  }),
                ]}
                success="Successfully set the default version."
              >
                Launches that name no version use version <b>{shown.VersionNumber}</b>.
              </templates.Confirm>
            }
            items={[
              {
                label: 'Version',
                value: (
                  <SelectField
                    title="Show version"
                    options={sorted.map(({ VersionNumber, DefaultVersion }) => ({
                      value: String(VersionNumber),
                      label: `${VersionNumber}${DefaultVersion ? ' (Default)' : ''}`,
                    }))}
                    value={String(shown.VersionNumber)}
                    onChange={setChosen}
                  />
                ),
              },
              { label: 'Description', value: shown.VersionDescription ?? '-' },
              { label: 'Date created', value: formatDate(shown.CreateTime) },
              {
                label: 'AMI ID',
                value: data.ImageId ? <ResourceLink kind="image" id={data.ImageId} /> : '-',
              },
              { label: 'Instance type', value: data.InstanceType ?? '-' },
              { label: 'Key pair name', value: data.KeyName ?? '-' },
              {
                label: 'Security groups',
                value: data.SecurityGroupIds?.length
                  ? data.SecurityGroupIds.map((id) => (
                      <div key={id}>
                        <ResourceLink kind="securityGroup" id={id} />
                      </div>
                    ))
                  : '-',
              },
              {
                label: 'User data',
                value: data.UserData ? (
                  <pre style={{ margin: 0, overflow: 'auto' }} tabIndex={0}>
                    {fromBase64(data.UserData)}
                  </pre>
                ) : (
                  '-'
                ),
              },
            ]}
          />
        );
      }}
    </Load>
  );
}
