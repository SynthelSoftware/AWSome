import type { Ec2Outputs, Route } from '@awsome/shared';
import StatusIndicator, {
  type StatusIndicatorProps,
} from '@cloudscape-design/components/status-indicator';
import type { ReactNode } from 'react';
import { formatDate } from '../../format.ts';
import { ResourceTable, type Column } from '../../ResourceTable.tsx';
import { ResourceActions } from './actions.tsx';
import {
  InternetGatewayDetail,
  NatGatewayDetail,
  NetworkAclDetail,
  RouteTableDetail,
  SecurityGroupDetail,
  SubnetDetail,
  VpcDetail,
} from './Details.tsx';
import { command, kinds, label, useInVpc, type Kind, type Resource } from './ec2.ts';
import { LinkButton, ResourceLink, VpcAction } from './parts.tsx';

interface ListProps {
  /** Shows only this VPC's resources, in a tab. */
  vpcId?: string;
}

const states: Record<string, StatusIndicatorProps.Type> = {
  available: 'success',
  running: 'success',
  'in-use': 'success',
  completed: 'success',
  ok: 'success',
  creating: 'in-progress',
  stopping: 'in-progress',
  'shutting-down': 'in-progress',
  stopped: 'stopped',
  terminated: 'stopped',
  active: 'success',
  pending: 'in-progress',
  deleting: 'in-progress',
  deleted: 'stopped',
  failed: 'error',
  blackhole: 'error',
};
export const State = ({ children }: { children: string }) => (
  <StatusIndicator type={states[children] ?? 'info'}>
    {children[0]!.toUpperCase() + children.slice(1)}
  </StatusIndicator>
);

/** The name, the ID as a link, this kind's own columns, and the VPC unless it is already known. */
function columnsFor<K extends Kind>(
  kind: K,
  own: Column<Resource<K>>[],
  vpcId: string | undefined,
): [Column<Resource<K>>, ...Column<Resource<K>>[]] {
  const ofVpc: Column<Resource<K>> = {
    id: 'vpc',
    header: 'VPC',
    cell: (item) =>
      'VpcId' in item && item.VpcId ? <ResourceLink kind="vpc" id={item.VpcId} /> : '-',
  };
  return [
    { id: 'name', header: 'Name', cell: ({ Name }) => Name || '-', sortingField: 'Name' },
    {
      id: 'id',
      header: `${kinds[kind].singular[0]!.toUpperCase()}${kinds[kind].singular.slice(1)} ID`,
      cell: ({ Id }) => <ResourceLink kind={kind} id={Id} />,
      sortingField: 'Id',
    },
    ...own,
    ...(['subnet', 'routeTable', 'natGateway', 'securityGroup', 'networkAcl'].includes(kind) &&
    vpcId === undefined
      ? [ofVpc]
      : []),
  ];
}

interface ResourceListProps<K extends Kind> extends ListProps {
  kind: K;
  description: string;
  columns: Column<Resource<K>>[];
  panel: (id: string) => ReactNode;
  /** Shown instead of the button that opens the page for creating one. */
  create?: ReactNode;
  /** Shown before the "Actions" menu. */
  actions?: (selected: Resource<K>[]) => ReactNode;
  filters?: ReactNode;
  /** Leaves out some, according to the filters. */
  accept?: (item: Resource<K>) => boolean;
}
export function ResourceList<K extends Kind>(props: ResourceListProps<K>) {
  const { kind, vpcId, description, columns, panel } = props;
  const { title, singular, plural, type, service = 'vpc' } = kinds[kind];
  const query = useInVpc(kind, vpcId);
  const { accept } = props;
  return (
    <ResourceTable
      id={`${service}.${kinds[kind].path}`}
      filters={props.filters}
      fullPage={vpcId === undefined}
      title={title}
      description={description}
      singular={singular}
      plural={plural}
      query={accept ? ({ ...query, data: query.data?.filter(accept) } as typeof query) : query}
      keyOf={({ Id }) => Id}
      nameOf={label}
      selection="multi"
      {...(vpcId === undefined && { panel: ({ Id }: Resource<K>) => panel(Id) })}
      columns={columnsFor(kind, columns, vpcId)}
      actions={(selected) => (
        <>
          {props.actions?.(selected)}
          <ResourceActions kind={kind} items={selected} />
          {props.create ?? (
            <LinkButton
              primary={vpcId === undefined}
              href={`/${service}/create-${type === 'natgateway' ? 'nat-gateway' : type}${vpcId ? `?vpc=${vpcId}` : ''}`}
            >
              {`Create ${singular}`}
            </LinkButton>
          )}
        </>
      )}
    />
  );
}

const yesNo = (value: boolean | undefined) => (value ? 'Yes' : 'No');

export const VpcList = () => (
  <ResourceList
    kind="vpc"
    panel={(id) => <VpcDetail id={id} />}
    description="A VPC is a private network in one Region."
    columns={[
      { id: 'state', header: 'State', cell: ({ State: state }) => <State>{state}</State> },
      {
        id: 'cidr',
        header: 'IPv4 CIDR',
        cell: ({ CidrBlock, CidrBlockAssociationSet }) =>
          CidrBlockAssociationSet?.map((block) => block.CidrBlock).join(', ') || CidrBlock,
        sortingField: 'CidrBlock',
      },
      { id: 'default', header: 'Default VPC', cell: ({ IsDefault }) => yesNo(IsDefault) },
    ]}
  />
);

export const SubnetList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="subnet"
    panel={(id) => <SubnetDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="A subnet is a range of a VPC's addresses in one Availability Zone."
    columns={[
      { id: 'state', header: 'State', cell: ({ State: state }) => <State>{state}</State> },
      {
        id: 'cidr',
        header: 'IPv4 CIDR',
        cell: (item) => item.CidrBlock,
        sortingField: 'CidrBlock',
      },
      {
        id: 'zone',
        header: 'Availability Zone',
        cell: (item) => item.AvailabilityZone,
        sortingField: 'AvailabilityZone',
      },
      {
        id: 'free',
        header: 'Available IPv4 addresses',
        cell: (item) => item.AvailableIpAddressCount ?? '-',
        sortingField: 'AvailableIpAddressCount',
      },
    ]}
  />
);

export const RouteTableList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="routeTable"
    panel={(id) => <RouteTableDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="A route table decides where a subnet's traffic goes."
    columns={[
      {
        id: 'subnets',
        header: 'Explicit subnet associations',
        cell: ({ Associations }) => Associations?.filter(({ SubnetId }) => SubnetId).length || '-',
      },
      {
        id: 'main',
        header: 'Main',
        cell: ({ Associations }) => yesNo(Associations?.some(({ Main }) => Main)),
      },
    ]}
  />
);

export const InternetGatewayList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="internetGateway"
    panel={(id) => <InternetGatewayDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="An internet gateway connects a VPC to the internet."
    columns={[
      {
        id: 'state',
        header: 'State',
        cell: ({ Attachments }) => (Attachments?.length ? 'Attached' : 'Detached'),
      },
      {
        id: 'attached',
        header: 'Attached VPC',
        cell: ({ Attachments }) =>
          Attachments?.[0] ? <ResourceLink kind="vpc" id={Attachments[0].VpcId} /> : '-',
      },
    ]}
  />
);

export const NatGatewayList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="natGateway"
    panel={(id) => <NatGatewayDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="A NAT gateway lets private subnets reach out without being reachable."
    columns={[
      { id: 'state', header: 'State', cell: ({ State: state }) => <State>{state}</State> },
      {
        id: 'type',
        header: 'Connectivity type',
        cell: (item) => (item.ConnectivityType === 'private' ? 'Private' : 'Public'),
        sortingField: 'ConnectivityType',
      },
      {
        id: 'ip',
        header: 'Public IPv4 address',
        cell: ({ NatGatewayAddresses }) => NatGatewayAddresses?.[0]?.PublicIp ?? '-',
      },
      {
        id: 'subnet',
        header: 'Subnet',
        cell: ({ SubnetId }) => <ResourceLink kind="subnet" id={SubnetId} />,
      },
      {
        id: 'created',
        header: 'Created',
        cell: ({ CreateTime }) => formatDate(CreateTime),
        sortingField: 'CreateTime',
      },
    ]}
  />
);

interface AllocateProps {
  onDone?: (allocationId: string) => void;
}
export const AllocateAddress = ({ onDone }: AllocateProps) => (
  <VpcAction
    primary={!onDone}
    {...(onDone && {
      onDone: (result: unknown) => onDone((result as Ec2Outputs['AllocateAddress']).AllocationId),
    })}
    button="Allocate Elastic IP address"
    title="Allocate Elastic IP address?"
    commands={[command('AllocateAddress', { Domain: 'vpc' })]}
    success="Successfully allocated an Elastic IP address."
  >
    This reserves one public IPv4 address. In AWS it costs money until you release it.
  </VpcAction>
);

export const AddressList = () => (
  <ResourceTable
    id="vpc.elastic-ips"
    fullPage
    title={kinds.address.title}
    description="Fixed public IPv4 addresses, for example for NAT gateways."
    singular={kinds.address.singular}
    plural={kinds.address.plural}
    query={useInVpc('address', undefined)}
    keyOf={({ Id }) => Id}
    nameOf={({ PublicIp, Name }) => (Name ? `${Name} (${PublicIp})` : PublicIp)}
    selection="multi"
    columns={[
      {
        id: 'ip',
        header: 'Allocated IPv4 address',
        cell: ({ PublicIp }) => PublicIp,
        sortingField: 'PublicIp',
      },
      { id: 'name', header: 'Name', cell: ({ Name }) => Name || '-', sortingField: 'Name' },
      { id: 'id', header: 'Allocation ID', cell: ({ Id }) => Id, sortingField: 'Id' },
      {
        id: 'used',
        header: 'Association',
        cell: ({ InstanceId, NetworkInterfaceId, AssociationId }) =>
          InstanceId || NetworkInterfaceId || AssociationId || '-',
      },
    ]}
    actions={(selected) => (
      <>
        <VpcAction
          button="Release"
          disabled={!selected.length || selected.some(({ AssociationId }) => AssociationId)}
          disabledReason={
            selected.some(({ AssociationId }) => AssociationId)
              ? 'The address is in use.'
              : undefined
          }
          title="Release Elastic IP addresses?"
          commands={selected.map(({ Id }) => command('ReleaseAddress', { AllocationId: Id }))}
          success="Successfully released Elastic IP addresses."
        >
          You give up <b>{selected.map(({ PublicIp }) => PublicIp).join(', ')}</b> and may not get
          the same address again.
        </VpcAction>
        <VpcAction
          button="Disassociate"
          disabled={selected.length !== 1 || !selected[0]!.InstanceId}
          title="Disassociate Elastic IP address?"
          commands={selected.flatMap(({ AssociationId }) =>
            AssociationId ? [command('DisassociateAddress', { AssociationId })] : [],
          )}
          success="Successfully disassociated the Elastic IP address."
        >
          <b>{selected[0]?.InstanceId}</b> can no longer be reached at{' '}
          <b>{selected[0]?.PublicIp}</b>.
        </VpcAction>
        {selected.length === 1 && !selected[0]!.AssociationId && (
          <LinkButton href={`/vpc/associate-address?address=${selected[0]!.Id}`}>
            Associate
          </LinkButton>
        )}
        <AllocateAddress />
      </>
    )}
  />
);

export const SecurityGroupList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="securityGroup"
    panel={(id) => <SecurityGroupDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="A security group is a firewall for resources such as instances."
    columns={[
      {
        id: 'group',
        header: 'Security group name',
        cell: ({ GroupName }) => GroupName,
        sortingField: 'GroupName',
      },
      {
        id: 'description',
        header: 'Description',
        cell: ({ Description }) => Description,
        sortingField: 'Description',
      },
    ]}
  />
);

export const NetworkAclList = ({ vpcId }: ListProps) => (
  <ResourceList
    kind="networkAcl"
    panel={(id) => <NetworkAclDetail id={id} />}
    {...(vpcId && { vpcId })}
    description="A network ACL is a firewall for whole subnets."
    columns={[
      {
        id: 'subnets',
        header: 'Associated subnets',
        cell: ({ Associations }) => Associations?.length || '-',
      },
      { id: 'default', header: 'Default', cell: ({ IsDefault }) => yesNo(IsDefault) },
    ]}
  />
);

/** Where a route leads, as a link when AWSome has a page for it. */
export function RouteTarget({ route }: { route: Route }) {
  if (route.NatGatewayId) return <ResourceLink kind="natGateway" id={route.NatGatewayId} />;
  if (route.GatewayId?.startsWith('igw-')) {
    return <ResourceLink kind="internetGateway" id={route.GatewayId} />;
  }
  return (
    route.GatewayId ??
    route.InstanceId ??
    route.NetworkInterfaceId ??
    route.TransitGatewayId ??
    route.VpcPeeringConnectionId ??
    '-'
  );
}
