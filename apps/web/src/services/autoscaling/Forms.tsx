import {
  autoscalingInputs,
  fromBase64,
  metricTypes,
  toBase64,
  type AutoScalingGroup,
  type AutoscalingInput,
  type LaunchTemplate,
  type LaunchTemplateVersion,
  type Tag,
} from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Textarea from '@cloudscape-design/components/textarea';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CommandWizard } from '../../CommandWizard.tsx';
import {
  Check,
  LinkButton,
  MultiField,
  SelectField,
  Stack,
  TextField,
  toNumber,
  useTags,
} from '../../fields.tsx';
import { KindEdit, TagsForm } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { InstanceTypeField } from '../ec2/fields.tsx';
import { useTargetGroups } from '../elb/elb.tsx';
import { label, useInVpc, useResource, useResources } from '../vpc/ec2.ts';
import { Pick } from '../vpc/parts.tsx';
import { groups, launchTemplates, scaling, subnetsOf, templates, useVersions } from './scaling.tsx';

export const CreateLaunchTemplate = () => <TemplateForm />;
export const CreateVersion = () => (
  <KindEdit kind={launchTemplates}>{(item) => <NewVersion item={item} />}</KindEdit>
);
function NewVersion({ item }: { item: LaunchTemplate }) {
  return (
    <Load query={useVersions(item.LaunchTemplateId)} what="versions" fresh>
      {(versions) => (
        <TemplateForm
          item={item}
          source={versions.find(({ VersionNumber }) => VersionNumber === item.LatestVersionNumber)!}
        />
      )}
    </Load>
  );
}

interface TemplateProps {
  item?: LaunchTemplate;
  /** The version whose values the new one starts with. */
  source?: LaunchTemplateVersion;
}
function TemplateForm({ item, source }: TemplateProps) {
  const before = source?.LaunchTemplateData;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [image, setImage] = useState(before?.ImageId ?? '');
  const [type, setType] = useState(before?.InstanceType ?? 't3.micro');
  const [key, setKey] = useState(before?.KeyName ?? '');
  const [security, setSecurity] = useState(before?.SecurityGroupIds ?? []);
  const [userData, setUserData] = useState(before?.UserData ? fromBase64(before.UserData) : '');
  const keys = useResources('keyPair');
  const allGroups = useResources('securityGroup');
  const architecture = useResource('image', image).data?.Architecture;
  const input = {
    ...(description && { VersionDescription: description }),
    LaunchTemplateData: {
      ImageId: image,
      InstanceType: type,
      ...(key && { KeyName: key }),
      ...(security.length && { SecurityGroupIds: security }),
      ...(userData && { UserData: toBase64(userData) }),
    },
  };
  return (
    <templates.Form
      title={item ? 'Modify template (Create new version)' : 'Create launch template'}
      description={
        item
          ? `Starts with version ${item.LatestVersionNumber} of ${item.LaunchTemplateName}. Versions themselves never change.`
          : 'Stores how instances start, so groups and people launch them the same way.'
      }
      submitText={item ? 'Create template version' : 'Create launch template'}
      commands={[
        item
          ? templates.command('CreateLaunchTemplateVersion', {
              LaunchTemplateId: item.LaunchTemplateId,
              ...input,
            })
          : templates.command('CreateLaunchTemplate', { LaunchTemplateName: name, ...input }),
      ]}
      success={
        item
          ? 'Successfully created a new version.'
          : `Successfully created launch template ${name}.`
      }
      returnTo={
        item
          ? `/autoscaling/launch-templates/${item.LaunchTemplateId}`
          : '/autoscaling/launch-templates'
      }
    >
      {(error, field) => (
        <Stack>
          {!item && (
            <TextField
              title="Launch template name"
              value={name}
              onChange={setName}
              error={field === 'LaunchTemplateName' ? error : undefined}
            />
          )}
          <TextField
            title="Template version description - optional"
            value={description}
            onChange={setDescription}
            error={field === 'VersionDescription' ? error : undefined}
          />
          <Pick
            kind="image"
            title="Amazon Machine Image (AMI)"
            value={image}
            onChange={setImage}
            error={field === 'LaunchTemplateData' ? error : undefined}
          />
          <InstanceTypeField value={type} onChange={setType} architecture={architecture} />
          <SelectField
            title="Key pair name - optional"
            query={keys}
            options={[
              { value: '-', label: "Don't include in launch template" },
              ...(keys.data ?? []).map(({ KeyName }) => ({ value: KeyName })),
            ]}
            value={key || '-'}
            onChange={(next) => setKey(next === '-' ? '' : next)}
          />
          <MultiField
            title="Security groups - optional"
            description="From the VPC in which the instances start."
            query={allGroups}
            options={(allGroups.data ?? []).map((group) => ({
              value: group.Id,
              label: label(group),
              ...(group.VpcId && { description: group.VpcId }),
            }))}
            value={security}
            onChange={setSecurity}
            placeholder="Choose security groups"
          />
          <FormField
            label="User data - optional"
            description="A script that runs at the first start."
            stretch
          >
            <Textarea
              value={userData}
              onChange={({ detail }) => setUserData(detail.value)}
              placeholder="#!/bin/sh"
              rows={6}
              spellcheck={false}
            />
          </FormField>
        </Stack>
      )}
    </templates.Form>
  );
}

interface LaunchState {
  template: string;
  version: string;
  subnets: string[];
}
/** Which template the group launches from, and where. */
function useLaunch(before: LaunchState) {
  const [state, setState] = useState(before);
  const all = launchTemplates.useList();
  const versions = useVersions(state.template, state.template !== '');
  return {
    state,
    input: {
      LaunchTemplate: { LaunchTemplateId: state.template, Version: state.version },
      VPCZoneIdentifier: state.subnets.join(','),
    },
    templateFields: (error?: string) => (
      <>
        <SelectField
          title="Launch template"
          query={all}
          options={(all.data ?? []).map((one) => ({
            value: one.LaunchTemplateId,
            label: one.LaunchTemplateName,
            description: one.LaunchTemplateId,
          }))}
          empty="No launch templates"
          placeholder="Choose a launch template"
          value={state.template}
          onChange={(template) => setState({ ...state, template, version: '$Default' })}
          error={error}
        />
        <SelectField
          title="Version"
          options={[
            { value: '$Default', label: 'Default' },
            { value: '$Latest', label: 'Latest' },
            ...(versions.data ?? []).map(({ VersionNumber }) => ({ value: String(VersionNumber) })),
          ]}
          value={state.version}
          onChange={(version) => setState({ ...state, version })}
        />
      </>
    ),
    setSubnets: (subnets: string[]) => setState({ ...state, subnets }),
  };
}

const sizeFields = [
  ['desired', 'Desired capacity'],
  ['min', 'Min desired capacity'],
  ['max', 'Max desired capacity'],
] as const;
type Size = Record<(typeof sizeFields)[number][0], string>;
const SizeFields = ({ size, onChange }: { size: Size; onChange: (size: Size) => void }) =>
  sizeFields.map(([key, title]) => (
    <TextField
      key={key}
      title={title}
      number
      value={size[key]}
      onChange={(value) => onChange({ ...size, [key]: value })}
    />
  ));
const sizeInput = ({ desired, min, max }: Size) => ({
  MinSize: toNumber(min),
  MaxSize: toNumber(max),
  DesiredCapacity: toNumber(desired),
});

interface PolicyState {
  name: string;
  metric: keyof typeof metricTypes;
  target: string;
  scaleIn: boolean;
}
const newPolicy: PolicyState = {
  name: 'Target Tracking Policy',
  metric: 'ASGAverageCPUUtilization',
  target: '50',
  scaleIn: true,
};
const policyInput = (group: string, policy: PolicyState): AutoscalingInput<'PutScalingPolicy'> => ({
  AutoScalingGroupName: group,
  PolicyName: policy.name,
  PolicyType: 'TargetTrackingScaling',
  TargetTrackingConfiguration: {
    PredefinedMetricSpecification: { PredefinedMetricType: policy.metric },
    TargetValue: toNumber(policy.target),
    ...(!policy.scaleIn && { DisableScaleIn: true }),
  },
});
interface PolicyProps {
  policy: PolicyState;
  onChange: (policy: PolicyState) => void;
}
const PolicyFields = ({ policy, onChange }: PolicyProps) => (
  <>
    <TextField
      title="Scaling policy name"
      value={policy.name}
      onChange={(name) => onChange({ ...policy, name })}
    />
    <SelectField
      title="Metric type"
      options={Object.entries(metricTypes).map(([value, text]) => ({
        value: value as PolicyState['metric'],
        label: text,
      }))}
      value={policy.metric}
      onChange={(metric) => onChange({ ...policy, metric })}
    />
    <TextField
      title="Target value"
      number
      value={policy.target}
      onChange={(target) => onChange({ ...policy, target })}
    />
    <Check checked={!policy.scaleIn} onChange={(off) => onChange({ ...policy, scaleIn: !off })}>
      Disable scale in to create only a scale-out policy
    </Check>
  </>
);

const zoneOptions = (subnets: ReturnType<typeof useInVpc<'subnet'>>) =>
  (subnets.data ?? []).map((subnet) => ({
    value: subnet.Id,
    label: label(subnet),
    description: `${subnet.AvailabilityZone}, ${subnet.CidrBlock}`,
  }));

/** The steps of the AWS console. Notifications and instance requirements are left out. */
export function CreateGroup() {
  const runner = scaling.useRunner();
  const [name, setName] = useState('');
  const launch = useLaunch({
    template: useSearchParams()[0].get('template') ?? '',
    version: '$Default',
    subnets: [],
  });
  const vpcs = useResources('vpc');
  const [chosenVpc, setVpc] = useState('');
  const vpcId = chosenVpc || (vpcs.data?.find(({ IsDefault }) => IsDefault)?.Id ?? '');
  const subnets = useInVpc('subnet', vpcId);
  const targets = useTargetGroups();
  const [targetGroups, setTargetGroups] = useState<string[]>([]);
  const [elbHealth, setElbHealth] = useState(false);
  const [grace, setGrace] = useState('300');
  const [size, setSize] = useState<Size>({ desired: '1', min: '1', max: '1' });
  const [tracking, setTracking] = useState('none');
  const [policy, setPolicy] = useState(newPolicy);
  const { tags, field: tagsField } = useTags();

  const input: AutoscalingInput<'CreateAutoScalingGroup'> = {
    AutoScalingGroupName: name,
    ...launch.input,
    HealthCheckType: elbHealth && targetGroups.length ? 'ELB' : 'EC2',
    HealthCheckGracePeriod: toNumber(grace),
    ...sizeInput(size),
    ...(targetGroups.length && { TargetGroupARNs: targetGroups }),
    ...(tags.length && { Tags: tags.map((tag) => groupTag(name, tag)) }),
  };
  const create = autoscalingInputs.CreateAutoScalingGroup.safeParse(input).error?.issues ?? [];
  const problem = (...fields: string[]) =>
    create.find(({ path }) => fields.includes(String(path[0])))?.message;
  const policyProblem =
    tracking === 'target'
      ? autoscalingInputs.PutScalingPolicy.safeParse(policyInput(name || 'x', policy)).error
          ?.issues[0]?.message
      : undefined;
  const nameProblem = problem('AutoScalingGroupName');
  const templateProblem = problem('LaunchTemplate');
  const template = launchTemplates
    .useList()
    .data?.find(({ LaunchTemplateId }) => LaunchTemplateId === launch.state.template);

  return (
    <CommandWizard
      runner={runner}
      submitText="Create Auto Scaling group"
      commands={[
        scaling.command('CreateAutoScalingGroup', input),
        ...(tracking === 'target'
          ? [scaling.command('PutScalingPolicy', policyInput(name, policy))]
          : []),
      ]}
      success={`Successfully created Auto Scaling group ${name}.`}
      returnTo={`/autoscaling/groups/${encodeURIComponent(name)}`}
      cancelTo="/autoscaling/groups"
      steps={[
        {
          title: 'Choose launch template',
          problem: nameProblem ?? templateProblem,
          content: (error) => (
            <Stack>
              <TextField
                title="Auto Scaling group name"
                value={name}
                onChange={setName}
                constraint="Up to 255 characters. Unique in this Region."
                error={error && nameProblem}
              />
              {launch.templateFields(error && templateProblem)}
              <LinkButton href="/autoscaling/create-launch-template">
                Create a launch template
              </LinkButton>
            </Stack>
          ),
        },
        {
          title: 'Choose instance launch options',
          problem: problem('VPCZoneIdentifier'),
          content: (error) => (
            <Stack>
              <Pick
                kind="vpc"
                title="VPC"
                value={vpcId}
                onChange={(id) => {
                  setVpc(id);
                  launch.setSubnets([]);
                }}
              />
              <MultiField
                title="Availability Zones and subnets"
                query={subnets}
                options={zoneOptions(subnets)}
                value={launch.state.subnets}
                onChange={launch.setSubnets}
                placeholder="Choose subnets"
                error={error}
              />
            </Stack>
          ),
        },
        {
          title: 'Integrate with other services',
          optional: true,
          problem: problem('HealthCheckGracePeriod'),
          content: (error) => (
            <Stack>
              <MultiField
                title="Load balancer target groups"
                description="New instances are registered there. Leave empty for no load balancer."
                query={targets}
                options={(targets.data ?? [])
                  .filter(({ VpcId }) => VpcId === vpcId)
                  .map(({ TargetGroupArn, TargetGroupName }) => ({
                    value: TargetGroupArn,
                    label: TargetGroupName,
                  }))}
                value={targetGroups}
                onChange={setTargetGroups}
                empty="No target groups in this VPC"
                placeholder="Choose target groups"
              />
              <Check
                checked={elbHealth}
                onChange={setElbHealth}
                description="Also replaces instances that the load balancer finds unhealthy. Needs a target group."
              >
                Turn on Elastic Load Balancing health checks
              </Check>
              <TextField
                title="Health check grace period (seconds)"
                number
                value={grace}
                onChange={setGrace}
                constraint="How long a new instance may take to start."
                error={error}
              />
            </Stack>
          ),
        },
        {
          title: 'Configure group size and scaling',
          problem: problem('MinSize', 'MaxSize', 'DesiredCapacity') ?? policyProblem,
          content: (error) => (
            <Stack>
              <SizeFields size={size} onChange={setSize} />
              <FormField label="Automatic scaling">
                <RadioGroup
                  value={tracking}
                  onChange={({ detail }) => setTracking(detail.value)}
                  items={[
                    { value: 'none', label: 'No scaling policies' },
                    { value: 'target', label: 'Target tracking scaling policy' },
                  ]}
                />
              </FormField>
              {tracking === 'target' && <PolicyFields policy={policy} onChange={setPolicy} />}
              {error && <FormField errorText={error} />}
            </Stack>
          ),
        },
        {
          title: 'Add tags',
          optional: true,
          problem: problem('Tags'),
          content: (error) => tagsField(error),
        },
        {
          title: 'Review',
          content: () => (
            <KeyValuePairs
              columns={2}
              items={[
                { label: 'Auto Scaling group name', value: name },
                {
                  label: 'Launch template',
                  value: `${template?.LaunchTemplateName ?? '-'}, version ${launch.state.version.replace('$', '')}`,
                },
                { label: 'Subnets', value: launch.state.subnets.join(', ') },
                { label: 'Target groups', value: targetGroups.length || 'No load balancer' },
                {
                  label: 'Group size',
                  value: `Desired ${size.desired}, min ${size.min}, max ${size.max}`,
                },
                {
                  label: 'Scaling policy',
                  value:
                    tracking === 'target'
                      ? `${metricTypes[policy.metric]} at ${policy.target}`
                      : 'No scaling policies',
                },
                { label: 'Tags', value: tags.length },
              ]}
            />
          ),
        },
      ]}
    />
  );
}

const groupTag = (name: string, tag: Tag) => ({
  ...tag,
  ResourceId: name,
  ResourceType: 'auto-scaling-group' as const,
  PropagateAtLaunch: true,
});

export const EditGroup = () => (
  <KindEdit kind={groups}>
    {(item, returnTo) => <GroupForm item={item} returnTo={returnTo} />}
  </KindEdit>
);
function GroupForm({ item, returnTo }: { item: AutoScalingGroup; returnTo: string }) {
  const launch = useLaunch({
    template: item.LaunchTemplate?.LaunchTemplateId ?? '',
    version: item.LaunchTemplate?.Version ?? '$Default',
    subnets: subnetsOf(item),
  });
  const [size, setSize] = useState<Size>({
    desired: String(item.DesiredCapacity),
    min: String(item.MinSize),
    max: String(item.MaxSize),
  });
  const [elbHealth, setElbHealth] = useState(item.HealthCheckType === 'ELB');
  const [grace, setGrace] = useState(String(item.HealthCheckGracePeriod ?? 0));
  const all = useResources('subnet');
  const vpcId = all.data?.find(({ Id }) => launch.state.subnets.includes(Id))?.VpcId;
  const subnets = { ...all, data: all.data?.filter((subnet) => subnet.VpcId === vpcId) };
  return (
    <scaling.Form
      title="Edit Auto Scaling group"
      description={`${item.AutoScalingGroupName}. A new launch template applies to instances started from now on.`}
      submitText="Update"
      commands={[
        scaling.command('UpdateAutoScalingGroup', {
          AutoScalingGroupName: item.AutoScalingGroupName,
          ...launch.input,
          ...sizeInput(size),
          HealthCheckType: elbHealth ? 'ELB' : 'EC2',
          HealthCheckGracePeriod: toNumber(grace),
        }),
      ]}
      success="Successfully updated the Auto Scaling group."
      returnTo={returnTo}
    >
      {(error, field) => (
        <Stack>
          <SizeFields size={size} onChange={setSize} />
          {/Size|Capacity/.test(field ?? '') && error && <FormField errorText={error} />}
          {launch.templateFields(field === 'LaunchTemplate' ? error : undefined)}
          <MultiField
            title="Availability Zones and subnets"
            query={all}
            options={zoneOptions(subnets as typeof all)}
            value={launch.state.subnets}
            onChange={launch.setSubnets}
            error={field === 'VPCZoneIdentifier' ? error : undefined}
          />
          <Check checked={elbHealth} onChange={setElbHealth}>
            Turn on Elastic Load Balancing health checks
          </Check>
          <TextField
            title="Health check grace period (seconds)"
            number
            value={grace}
            onChange={setGrace}
            error={field === 'HealthCheckGracePeriod' ? error : undefined}
          />
        </Stack>
      )}
    </scaling.Form>
  );
}

export const CreatePolicy = () => (
  <KindEdit kind={groups}>
    {({ AutoScalingGroupName }, returnTo) => (
      <PolicyForm group={AutoScalingGroupName} returnTo={returnTo} />
    )}
  </KindEdit>
);
function PolicyForm({ group, returnTo }: { group: string; returnTo: string }) {
  const [policy, setPolicy] = useState(newPolicy);
  return (
    <scaling.Form
      title="Create dynamic scaling policy"
      description={`Target tracking for ${group}`}
      submitText="Create"
      commands={[scaling.command('PutScalingPolicy', policyInput(group, policy))]}
      success="Successfully created the scaling policy."
      returnTo={`${returnTo}?tab=scaling`}
    >
      {(error) => (
        <Stack>
          <PolicyFields policy={policy} onChange={setPolicy} />
          {error && <FormField errorText={error} />}
        </Stack>
      )}
    </scaling.Form>
  );
}

export const GroupTags = () => (
  <KindEdit kind={groups}>
    {({ AutoScalingGroupName: name, Tags = [] }, returnTo) => (
      <TagsFormOfGroup name={name} tags={Tags} returnTo={returnTo} />
    )}
  </KindEdit>
);
function TagsFormOfGroup({
  name,
  tags,
  returnTo,
}: {
  name: string;
  tags: Tag[];
  returnTo: string;
}) {
  const resource = { ResourceId: name, ResourceType: 'auto-scaling-group' as const };
  return (
    <TagsForm
      runner={scaling.useRunner()}
      name={name}
      tags={tags.map(({ Key, Value }) => ({ Key, Value }))}
      returnTo={returnTo}
      save={(changed, removed) => [
        ...(removed.length
          ? [scaling.command('DeleteTags', { Tags: removed.map((Key) => ({ ...resource, Key })) })]
          : []),
        ...(changed.length
          ? [
              scaling.command('CreateOrUpdateTags', {
                Tags: changed.map((tag) => groupTag(name, tag)),
              }),
            ]
          : []),
      ]}
    />
  );
}
