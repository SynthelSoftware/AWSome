import {
  elbInputs,
  type ElbOutputs,
  type Listener,
  type LoadBalancer,
  type TargetGroup,
  type TargetHealth,
} from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import { serviceApi } from '../../aws.tsx';
import { ButtonRow } from '../../ButtonRow.tsx';
import { EditButton, tagsTab } from '../../Detail.tsx';
import { LinkButton } from '../../fields.tsx';
import { formatDate } from '../../format.ts';
import { pathOf, type Kind } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { Settings } from '../../Settings.tsx';
import { State } from '../../State.tsx';
import { ResourceLink } from '../vpc/parts.tsx';
import { describeAction, nameFromArn } from './rules.ts';

export const elb = serviceApi<ElbOutputs>()({
  service: 'elbv2',
  inputs: elbInputs,
  next: ['NextMarker', 'Marker'],
});
const { command } = elb;

export const useLoadBalancers = () =>
  elb.useAll('DescribeLoadBalancers', {}, (page) => page.LoadBalancers, {
    poll: (all) => all.some(({ State: state }) => state?.Code === 'provisioning'),
  });
export const useTargetGroups = () =>
  elb.useAll('DescribeTargetGroups', {}, (page) => page.TargetGroups);
export const useListeners = (LoadBalancerArn: string) =>
  elb.useAll('DescribeListeners', { LoadBalancerArn }, (page) => page.Listeners);
export const useElbTags = (arn: string) => elb.useCall('DescribeTags', { ResourceArns: [arn] });

export const TargetGroupLink = ({ arn }: { arn: string }) => (
  <PageLink href={`/elb/target-groups/${nameFromArn(arn)}`}>{nameFromArn(arn)}</PageLink>
);
function Tags({ arn, path }: { arn: string; path: string }) {
  return (
    <Load query={useElbTags(arn)} what="tags">
      {({ TagDescriptions }) => tagsTab(TagDescriptions?.[0]?.Tags, path).content}
    </Load>
  );
}

/** Ports that the emulator's container publishes. Others answer only inside Docker. */
export const isReachable = (port: number) => port >= 8080 && port <= 8089;

export const loadBalancers: Kind<LoadBalancer> = {
  path: '/elb/load-balancers',
  title: 'Load balancers',
  description: 'A load balancer spreads incoming requests across targets such as instances.',
  singular: 'load balancer',
  plural: 'load balancers',
  useRunner: elb.useRunner,
  useList: useLoadBalancers,
  keyOf: ({ LoadBalancerName }) => LoadBalancerName,
  arn: ({ LoadBalancerArn }) => LoadBalancerArn,
  create: { href: '/elb/create-load-balancer' },
  pages: [
    ['Edit security groups', 'security-groups'],
    ['Edit load balancer attributes', 'attributes'],
    ['Manage tags', 'tags'],
  ],
  remove: ({ LoadBalancerArn, LoadBalancerName }) => [
    {
      ...command('DeleteLoadBalancer', { LoadBalancerArn }),
      text: `Delete load balancer ${LoadBalancerName} with its listeners and rules`,
    },
  ],
  columns: [
    {
      id: 'state',
      header: 'State',
      cell: ({ State: state }) => <State>{state?.Code ?? '-'}</State>,
    },
    { id: 'type', header: 'Type', cell: ({ Type }) => Type },
    { id: 'scheme', header: 'Scheme', cell: ({ Scheme }) => Scheme ?? '-' },
    {
      id: 'vpc',
      header: 'VPC ID',
      cell: ({ VpcId }) => (VpcId ? <ResourceLink kind="vpc" id={VpcId} /> : '-'),
    },
    {
      id: 'zones',
      header: 'Availability Zones',
      cell: ({ AvailabilityZones = [] }) =>
        AvailabilityZones.map(({ ZoneName }) => ZoneName).join(', '),
    },
    {
      id: 'created',
      header: 'Date created',
      cell: ({ CreatedTime }) => formatDate(CreatedTime),
      sortingField: 'CreatedTime',
    },
  ],
  summary: (item) => [
    { label: 'Load balancer type', value: item.Type },
    { label: 'Status', value: <State>{item.State?.Code ?? '-'}</State> },
    { label: 'Scheme', value: item.Scheme ?? '-' },
    { label: 'VPC', value: item.VpcId ? <ResourceLink kind="vpc" id={item.VpcId} /> : '-' },
    { label: 'DNS name', value: item.DNSName },
    { label: 'Date created', value: formatDate(item.CreatedTime) },
  ],
  tabs: (item) => [
    {
      id: 'listeners',
      label: 'Listeners and rules',
      content: <Listeners item={item} />,
    },
    {
      id: 'network',
      label: 'Network mapping',
      content: (
        <Settings
          title="Network mapping"
          items={(item.AvailabilityZones ?? []).map(({ ZoneName, SubnetId }) => ({
            label: ZoneName,
            value: SubnetId ? <ResourceLink kind="subnet" id={SubnetId} /> : '-',
          }))}
        />
      ),
    },
    {
      id: 'security',
      label: 'Security',
      content: (
        <Settings
          title="Security groups"
          edit={`${pathOf(loadBalancers, item)}/security-groups`}
          items={(item.SecurityGroups ?? []).map((id, index) => ({
            label: `Security group ${index + 1}`,
            value: <ResourceLink kind="securityGroup" id={id} />,
          }))}
        />
      ),
    },
    {
      id: 'attributes',
      label: 'Attributes',
      content: <LoadBalancerAttributes item={item} />,
    },
    {
      id: 'tags',
      label: 'Tags',
      content: <Tags arn={item.LoadBalancerArn} path={pathOf(loadBalancers, item)} />,
    },
  ],
};

const attributeValue = (attributes: { Key: string; Value: string }[] | undefined, key: string) =>
  attributes?.find(({ Key }) => Key === key)?.Value ?? '';
export const loadBalancerAttributes = {
  protection: 'deletion_protection.enabled',
  idle: 'idle_timeout.timeout_seconds',
};
export const targetGroupAttributes = {
  delay: 'deregistration_delay.timeout_seconds',
  sticky: 'stickiness.enabled',
  duration: 'stickiness.lb_cookie.duration_seconds',
};
export { attributeValue };

function LoadBalancerAttributes({ item }: { item: LoadBalancer }) {
  const { LoadBalancerArn } = item;
  const query = elb.useCall('DescribeLoadBalancerAttributes', { LoadBalancerArn });
  return (
    <Load query={query} what="attributes">
      {({ Attributes }) => (
        <Settings
          title="Attributes"
          edit={`${pathOf(loadBalancers, item)}/attributes`}
          items={[
            {
              label: 'Deletion protection',
              value:
                attributeValue(Attributes, loadBalancerAttributes.protection) === 'true'
                  ? 'On'
                  : 'Off',
            },
            {
              label: 'Connection idle timeout',
              value: `${attributeValue(Attributes, loadBalancerAttributes.idle)} seconds`,
            },
          ]}
        />
      )}
    </Load>
  );
}

function Listeners({ item }: { item: LoadBalancer }) {
  const path = pathOf(loadBalancers, item);
  return (
    <ResourceTable<Listener>
      id="elb.listeners"
      title="Listeners and rules"
      description="A listener checks for connection requests on its port."
      singular="listener"
      plural="listeners"
      query={useListeners(item.LoadBalancerArn)}
      keyOf={({ ListenerArn }) => ListenerArn}
      nameOf={({ Protocol, Port }) => `${Protocol}:${Port}`}
      actions={() => <LinkButton href={`${path}/add-listener`}>Add listener</LinkButton>}
      columns={[
        {
          id: 'port',
          header: 'Protocol:Port',
          cell: ({ Protocol, Port }) => (
            <PageLink href={`${path}/listeners/${Port}`}>{`${Protocol}:${Port}`}</PageLink>
          ),
        },
        {
          id: 'action',
          header: 'Default action',
          cell: ({ DefaultActions }) => DefaultActions.map(describeAction).join(', '),
        },
        {
          id: 'url',
          header: 'Address on this computer',
          cell: ({ Port }) =>
            isReachable(Port) ? (
              `http://localhost:${Port}`
            ) : (
              <Box color="text-body-secondary">Only ports 8080 to 8089</Box>
            ),
        },
      ]}
    />
  );
}

export const targetGroups: Kind<TargetGroup> = {
  path: '/elb/target-groups',
  title: 'Target groups',
  description: 'A target group receives requests from a load balancer and checks its targets.',
  singular: 'target group',
  plural: 'target groups',
  useRunner: elb.useRunner,
  useList: useTargetGroups,
  keyOf: ({ TargetGroupName }) => TargetGroupName,
  arn: ({ TargetGroupArn }) => TargetGroupArn,
  create: { href: '/elb/create-target-group' },
  pages: [
    ['Register targets', 'register-targets'],
    ['Edit health check settings', 'health-check'],
    ['Edit target group attributes', 'attributes'],
    ['Manage tags', 'tags'],
  ],
  whyNotDelete: ({ LoadBalancerArns }) =>
    LoadBalancerArns?.length ? 'A load balancer uses this target group.' : undefined,
  remove: ({ TargetGroupArn, TargetGroupName }) => [
    {
      ...command('DeleteTargetGroup', { TargetGroupArn }),
      text: `Delete target group ${TargetGroupName}. Its instances stay.`,
    },
  ],
  columns: [
    { id: 'port', header: 'Port', cell: ({ Port }) => Port ?? '-', sortingField: 'Port' },
    { id: 'protocol', header: 'Protocol', cell: ({ Protocol }) => Protocol ?? '-' },
    { id: 'type', header: 'Target type', cell: ({ TargetType }) => TargetType },
    {
      id: 'balancer',
      header: 'Load balancer',
      cell: ({ LoadBalancerArns = [] }) => LoadBalancerArns.map(nameFromArn).join(', ') || '-',
    },
    {
      id: 'vpc',
      header: 'VPC ID',
      cell: ({ VpcId }) => (VpcId ? <ResourceLink kind="vpc" id={VpcId} /> : '-'),
    },
  ],
  summary: (item) => [
    { label: 'Target type', value: item.TargetType },
    { label: 'Protocol : Port', value: `${item.Protocol ?? '-'}: ${item.Port ?? '-'}` },
    { label: 'VPC', value: item.VpcId ? <ResourceLink kind="vpc" id={item.VpcId} /> : '-' },
    {
      label: 'Load balancer',
      value: item.LoadBalancerArns?.length
        ? item.LoadBalancerArns.map((arn) => (
            <PageLink key={arn} href={`/elb/load-balancers/${nameFromArn(arn)}`}>
              {nameFromArn(arn)}
            </PageLink>
          ))
        : 'None associated',
    },
  ],
  tabs: (item) => [
    { id: 'targets', label: 'Targets', content: <Targets item={item} /> },
    {
      id: 'health',
      label: 'Health checks',
      content: (
        <Settings
          title="Health check settings"
          edit={`${pathOf(targetGroups, item)}/health-check`}
          items={[
            { label: 'Protocol', value: item.HealthCheckProtocol ?? '-' },
            { label: 'Path', value: item.HealthCheckPath ?? '-' },
            { label: 'Port', value: item.HealthCheckPort ?? '-' },
            {
              label: 'Healthy threshold',
              value: `${item.HealthyThresholdCount} consecutive health check successes`,
            },
            {
              label: 'Unhealthy threshold',
              value: `${item.UnhealthyThresholdCount} consecutive health check failures`,
            },
            { label: 'Timeout', value: `${item.HealthCheckTimeoutSeconds} seconds` },
            { label: 'Interval', value: `${item.HealthCheckIntervalSeconds} seconds` },
            { label: 'Success codes', value: item.Matcher?.HttpCode ?? '-' },
          ]}
        />
      ),
    },
    { id: 'attributes', label: 'Attributes', content: <TargetGroupAttributes item={item} /> },
    {
      id: 'tags',
      label: 'Tags',
      content: <Tags arn={item.TargetGroupArn} path={pathOf(targetGroups, item)} />,
    },
  ],
};

function TargetGroupAttributes({ item }: { item: TargetGroup }) {
  const { TargetGroupArn } = item;
  const query = elb.useCall('DescribeTargetGroupAttributes', { TargetGroupArn });
  return (
    <Load query={query} what="attributes">
      {({ Attributes }) => {
        const sticky = attributeValue(Attributes, targetGroupAttributes.sticky) === 'true';
        return (
          <Settings
            title="Attributes"
            edit={`${pathOf(targetGroups, item)}/attributes`}
            items={[
              {
                label: 'Deregistration delay',
                value: `${attributeValue(Attributes, targetGroupAttributes.delay)} seconds`,
              },
              {
                label: 'Stickiness',
                value: sticky
                  ? `On, for ${attributeValue(Attributes, targetGroupAttributes.duration)} seconds`
                  : 'Off',
              },
            ]}
          />
        );
      }}
    </Load>
  );
}

function Targets({ item }: { item: TargetGroup }) {
  const { TargetGroupArn } = item;
  const query = elb.useAll(
    'DescribeTargetHealth',
    { TargetGroupArn },
    (page) => page.TargetHealthDescriptions,
    { poll: (targets) => targets.length > 0 },
  );
  return (
    <ResourceTable<TargetHealth>
      id="elb.targets"
      title="Registered targets"
      singular="target"
      plural="targets"
      query={query}
      selection="multi"
      keyOf={({ Target }) => `${Target.Id}:${Target.Port}`}
      nameOf={({ Target }) => Target.Id}
      actions={(selected) => (
        <ButtonRow>
          <elb.Confirm
            button="Deregister"
            disabled={!selected.length}
            title="Deregister targets?"
            commands={[
              command('DeregisterTargets', {
                TargetGroupArn,
                Targets: selected.map(({ Target }) => Target),
              }),
            ]}
            success="Successfully deregistered."
          >
            The load balancer stops sending requests to{' '}
            <b>{selected.map(({ Target }) => Target.Id).join(', ')}</b>. The instances keep running.
          </elb.Confirm>
          <EditButton href={`${pathOf(targetGroups, item)}/register-targets`}>
            Register targets
          </EditButton>
        </ButtonRow>
      )}
      columns={[
        {
          id: 'id',
          header: 'Instance ID',
          cell: ({ Target }) => <ResourceLink kind="instance" id={Target.Id} />,
        },
        { id: 'port', header: 'Port', cell: ({ Target }) => Target.Port ?? '-' },
        {
          id: 'health',
          header: 'Health status',
          cell: ({ TargetHealth: health }) => <State>{health.State}</State>,
        },
        {
          id: 'details',
          header: 'Health status details',
          cell: ({ TargetHealth: health }) => health.Description ?? '-',
        },
      ]}
    />
  );
}
