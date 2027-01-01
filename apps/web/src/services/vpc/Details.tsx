import type { Route } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import type { TabsProps } from '@cloudscape-design/components/tabs';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Detail, EditButton, tagsTab } from '../../Detail.tsx';
import { formatDate } from '../../format.ts';
import { Load } from '../../Load.tsx';
import { useRegion } from '../../preferences.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import {
  command,
  kinds,
  label,
  pathOf,
  useEc2,
  useInVpc,
  useResource,
  type Kind,
  type Resource,
} from './ec2.ts';
import {
  destination,
  InternetGatewayList,
  NatGatewayList,
  NetworkAclList,
  RouteTableList,
  RouteTarget,
  SecurityGroupList,
  State,
  SubnetList,
} from './Lists.tsx';
import { DeleteResource, LinkButton, ResourceLink, VpcAction } from './parts.tsx';
import { AclRules, GroupRules } from './Rules.tsx';

interface PageProps<K extends Kind> {
  kind: K;
  summary: (item: Resource<K>) => { label: string; value: ReactNode }[];
  tabs: (item: Resource<K>) => TabsProps.Tab[];
  actions?: (item: Resource<K>) => ReactNode;
}
/** The detail page every kind shares: summary, its own tabs, tags, and deletion. */
function ResourceDetail<K extends Kind>({ kind, summary, tabs, actions }: PageProps<K>) {
  const id = useParams().id!;
  const navigate = useNavigate();
  const [region] = useRegion();
  const { singular, path, type } = kinds[kind];
  return (
    <Load query={useResource(kind, id)} what={singular}>
      {(item) => {
        if (!item) {
          return (
            <Alert type="error" header={`${id} was not found`}>
              There is no {singular} with this ID in {region}. It may be in another Region, which
              you can choose in the top navigation.
            </Alert>
          );
        }
        const owner = 'OwnerId' in item ? item.OwnerId : undefined;
        return (
          <Detail
            title={label(item)}
            arn={owner && `arn:aws:ec2:${region}:${owner}:${type}/${id}`}
            summary={summary(item)}
            actions={
              <>
                {actions?.(item)}
                <DeleteResource
                  kind={kind}
                  items={[item]}
                  onDone={() => navigate(`/vpc/${path}`)}
                />
              </>
            }
            tabs={[...tabs(item), tagsTab(item.Tags, pathOf(kind, id))]}
          />
        );
      }}
    </Load>
  );
}

const inVpc = (id: string) => ({ label: 'VPC', value: <ResourceLink kind="vpc" id={id} /> });
const onOff = (value: boolean | undefined) =>
  value === undefined ? '-' : value ? 'Enabled' : 'Disabled';

function Dns({ id, attribute }: { id: string; attribute: 'Support' | 'Hostnames' }) {
  const { data } = useEc2('DescribeVpcAttribute', {
    VpcId: id,
    Attribute: `enableDns${attribute}`,
  });
  return onOff(data?.[`EnableDns${attribute}`]?.Value);
}

export const VpcDetail = () => (
  <ResourceDetail
    kind="vpc"
    actions={({ Id }) => (
      <EditButton href={`${pathOf('vpc', Id)}/dns`}>Edit DNS settings</EditButton>
    )}
    summary={(vpc) => [
      { label: 'State', value: <State>{vpc.State}</State> },
      {
        label: 'IPv4 CIDR',
        value:
          vpc.CidrBlockAssociationSet?.map(({ CidrBlock }) => CidrBlock).join(', ') ||
          vpc.CidrBlock,
      },
      { label: 'Default VPC', value: vpc.IsDefault ? 'Yes' : 'No' },
      {
        label: 'Tenancy',
        value: vpc.InstanceTenancy === 'dedicated' ? 'Dedicated' : 'Default',
      },
      { label: 'DNS resolution', value: <Dns id={vpc.Id} attribute="Support" /> },
      { label: 'DNS hostnames', value: <Dns id={vpc.Id} attribute="Hostnames" /> },
    ]}
    tabs={({ Id }) => [
      { id: 'map', label: 'Resource map', content: <ResourceMap vpcId={Id} /> },
      { id: 'subnets', label: 'Subnets', content: <SubnetList vpcId={Id} /> },
      { id: 'route-tables', label: 'Route tables', content: <RouteTableList vpcId={Id} /> },
      {
        id: 'internet-gateways',
        label: 'Internet gateways',
        content: <InternetGatewayList vpcId={Id} />,
      },
      { id: 'nat-gateways', label: 'NAT gateways', content: <NatGatewayList vpcId={Id} /> },
      {
        id: 'security-groups',
        label: 'Security groups',
        content: <SecurityGroupList vpcId={Id} />,
      },
      { id: 'network-acls', label: 'Network ACLs', content: <NetworkAclList vpcId={Id} /> },
    ]}
  />
);

/** The table a subnet uses: its own, or else the main one of the VPC. */
const tableOf = (subnetId: string, tables: Resource<'routeTable'>[] | undefined) =>
  tables?.find((table) => table.Associations?.some(({ SubnetId }) => SubnetId === subnetId)) ??
  tables?.find((table) => table.Associations?.some(({ Main }) => Main));
const aclOf = (subnetId: string, acls: Resource<'networkAcl'>[] | undefined) =>
  acls?.find((acl) => acl.Associations?.some(({ SubnetId }) => SubnetId === subnetId));
const defaultRoute = (table: Resource<'routeTable'> | undefined): Route | undefined =>
  table?.Routes?.find((route) => route.DestinationCidrBlock === '0.0.0.0/0');

/** How the parts of a VPC fit together, one line for each subnet. */
function ResourceMap({ vpcId }: { vpcId: string }) {
  const subnets = useInVpc('subnet', vpcId);
  const tables = useInVpc('routeTable', vpcId);
  const acls = useInVpc('networkAcl', vpcId);
  const failed = [subnets, tables, acls].find(({ isError }) => isError);
  const query = {
    ...(failed ?? subnets),
    isPending: [subnets, tables, acls].some(({ isPending }) => isPending) && !failed,
  } as typeof subnets;
  return (
    <ResourceTable
      id="vpc.map"
      title="Resource map"
      description="Which route table and network ACL each subnet uses, and where its internet traffic goes."
      singular="subnet"
      plural="subnets"
      query={query}
      keyOf={({ Id }) => Id}
      nameOf={label}
      columns={[
        {
          id: 'subnet',
          header: 'Subnet',
          cell: (subnet) => (
            <>
              <ResourceLink kind="subnet" id={subnet.Id} />
              {subnet.Name && ` ${subnet.Name}`}
            </>
          ),
          sortingField: 'Id',
        },
        {
          id: 'zone',
          header: 'Availability Zone',
          cell: (subnet) => subnet.AvailabilityZone,
          sortingField: 'AvailabilityZone',
        },
        {
          id: 'table',
          header: 'Route table',
          cell: ({ Id }) => {
            const table = tableOf(Id, tables.data);
            if (!table) return '-';
            const main = table.Associations?.some(({ Main }) => Main);
            return (
              <>
                <ResourceLink kind="routeTable" id={table.Id} />
                {main && ' (main)'}
              </>
            );
          },
        },
        {
          id: 'internet',
          header: 'Internet traffic',
          cell: ({ Id }) => {
            const route = defaultRoute(tableOf(Id, tables.data));
            return route ? <RouteTarget route={route} /> : 'No route';
          },
        },
        {
          id: 'acl',
          header: 'Network ACL',
          cell: ({ Id }) => {
            const acl = aclOf(Id, acls.data);
            return acl ? <ResourceLink kind="networkAcl" id={acl.Id} /> : '-';
          },
        },
      ]}
    />
  );
}

export const SubnetDetail = () => (
  <ResourceDetail
    kind="subnet"
    actions={({ Id }) => (
      <EditButton href={`${pathOf('subnet', Id)}/edit`}>Edit settings</EditButton>
    )}
    summary={(subnet) => [
      { label: 'State', value: <State>{subnet.State}</State> },
      { label: 'IPv4 CIDR', value: subnet.CidrBlock },
      { label: 'Available IPv4 addresses', value: subnet.AvailableIpAddressCount ?? '-' },
      { label: 'Availability Zone', value: subnet.AvailabilityZone },
      inVpc(subnet.VpcId),
      {
        label: 'Auto-assign public IPv4 address',
        value: onOff(subnet.MapPublicIpOnLaunch),
      },
      { label: 'Default subnet', value: subnet.DefaultForAz ? 'Yes' : 'No' },
    ]}
    tabs={(subnet) => [
      { id: 'routes', label: 'Route table', content: <SubnetRoutes subnet={subnet} /> },
      { id: 'acl', label: 'Network ACL', content: <SubnetAclRules subnet={subnet} /> },
    ]}
  />
);

function SubnetRoutes({ subnet }: { subnet: Resource<'subnet'> }) {
  const tables = useInVpc('routeTable', subnet.VpcId);
  return (
    <Load query={tables} what="route tables">
      {(list) => {
        const table = tableOf(subnet.Id, list);
        return table ? (
          <Routes
            table={table}
            title={`Routes of ${label(table)}`}
            query={tables}
            actions={
              <LinkButton href={`${pathOf('subnet', subnet.Id)}/route-table`}>
                Edit route table association
              </LinkButton>
            }
          />
        ) : (
          'No route table.'
        );
      }}
    </Load>
  );
}

function SubnetAclRules({ subnet }: { subnet: Resource<'subnet'> }) {
  const acls = useInVpc('networkAcl', subnet.VpcId);
  return (
    <Load query={acls} what="network ACLs">
      {(list) => {
        const acl = aclOf(subnet.Id, list);
        return (
          <ResourceTable
            id="vpc.subnet-acl"
            title="Network ACL of this subnet"
            singular="network ACL"
            plural="network ACLs"
            query={{ ...acls, data: acl ? [acl] : [] } as typeof acls}
            keyOf={(item) => item.Id}
            nameOf={label}
            columns={[
              {
                id: 'id',
                header: 'Network ACL ID',
                cell: ({ Id }) => <ResourceLink kind="networkAcl" id={Id} />,
              },
              { id: 'name', header: 'Name', cell: ({ Name }) => Name || '-' },
            ]}
            actions={() => (
              <LinkButton href={`${pathOf('subnet', subnet.Id)}/network-acl`}>
                Edit network ACL association
              </LinkButton>
            )}
          />
        );
      }}
    </Load>
  );
}

interface RoutesProps {
  table: Resource<'routeTable'>;
  title: string;
  query: UseQueryResult<unknown>;
  actions?: ReactNode;
  editable?: boolean;
}
function Routes({ table, title, query, actions, editable }: RoutesProps) {
  const isLocal = (route: Route) => route.GatewayId === 'local';
  return (
    <ResourceTable
      id="vpc.routes"
      title={title}
      description="The most specific destination decides where traffic goes."
      singular="route"
      plural="routes"
      query={{ ...query, data: table.Routes ?? [] } as UseQueryResult<Route[]>}
      keyOf={destination}
      nameOf={destination}
      {...(editable && { selection: 'single' as const })}
      columns={[
        { id: 'destination', header: 'Destination', cell: destination },
        { id: 'target', header: 'Target', cell: (route) => <RouteTarget route={route} /> },
        {
          id: 'state',
          header: 'Status',
          cell: ({ State: state }) => (state ? <State>{state}</State> : '-'),
        },
      ]}
      actions={([route]) =>
        editable ? (
          <>
            <VpcAction
              button="Delete"
              disabled={
                !route ||
                isLocal(route) ||
                !(route.DestinationCidrBlock || route.DestinationIpv6CidrBlock)
              }
              disabledReason={
                route && isLocal(route) ? 'The local route connects the VPC itself.' : undefined
              }
              title={`Delete route to ${route ? destination(route) : ''}?`}
              commands={
                route
                  ? [
                      command('DeleteRoute', {
                        RouteTableId: table.Id,
                        ...(route.DestinationCidrBlock
                          ? { DestinationCidrBlock: route.DestinationCidrBlock }
                          : { DestinationIpv6CidrBlock: route.DestinationIpv6CidrBlock }),
                      }),
                    ]
                  : []
              }
              success="Successfully deleted the route."
            >
              Subnets with this table can no longer reach the destination through this route.
            </VpcAction>
            <LinkButton href={`${pathOf('routeTable', table.Id)}/add-route`}>Add route</LinkButton>
          </>
        ) : (
          actions
        )
      }
    />
  );
}

export const RouteTableDetail = () => (
  <ResourceDetail
    kind="routeTable"
    summary={(table) => [
      inVpc(table.VpcId),
      { label: 'Main', value: table.Associations?.some(({ Main }) => Main) ? 'Yes' : 'No' },
    ]}
    tabs={(table) => [
      { id: 'routes', label: 'Routes', content: <TableRoutes table={table} /> },
      {
        id: 'subnets',
        label: 'Subnet associations',
        content: <TableSubnets table={table} />,
      },
    ]}
  />
);
const TableRoutes = ({ table }: { table: Resource<'routeTable'> }) => (
  <Routes table={table} title="Routes" query={useResource('routeTable', table.Id)} editable />
);

function TableSubnets({ table }: { table: Resource<'routeTable'> }) {
  const query = useInVpc('subnet', table.VpcId);
  const links = new Map(
    table.Associations?.map((link) => [link.SubnetId, link.RouteTableAssociationId]),
  );
  return (
    <ResourceTable
      id="vpc.table-subnets"
      title="Explicit subnet associations"
      description="To add a subnet, open it and edit its route table association."
      singular="associated subnet"
      plural="associated subnets"
      query={{ ...query, data: query.data?.filter(({ Id }) => links.has(Id)) } as typeof query}
      keyOf={({ Id }) => Id}
      nameOf={label}
      selection="multi"
      columns={[
        {
          id: 'id',
          header: 'Subnet ID',
          cell: ({ Id }) => <ResourceLink kind="subnet" id={Id} />,
          sortingField: 'Id',
        },
        { id: 'name', header: 'Name', cell: ({ Name }) => Name || '-', sortingField: 'Name' },
        { id: 'cidr', header: 'IPv4 CIDR', cell: ({ CidrBlock }) => CidrBlock },
      ]}
      actions={(selected) => (
        <VpcAction
          button="Disassociate"
          disabled={!selected.length}
          title="Disassociate subnets?"
          commands={selected.map(({ Id }) =>
            command('DisassociateRouteTable', { AssociationId: links.get(Id)! }),
          )}
          success="Successfully disassociated subnets."
        >
          <b>{selected.map(label).join(', ')}</b> will use the main route table of the VPC.
        </VpcAction>
      )}
    />
  );
}

export const InternetGatewayDetail = () => (
  <ResourceDetail
    kind="internetGateway"
    actions={({ Id, Attachments }) => {
      const VpcId = Attachments?.[0]?.VpcId;
      return VpcId ? (
        <VpcAction
          button="Detach from VPC"
          title="Detach internet gateway?"
          commands={[command('DetachInternetGateway', { InternetGatewayId: Id, VpcId })]}
          success="Successfully detached the internet gateway."
        >
          <b>{VpcId}</b> loses its connection to the internet.
        </VpcAction>
      ) : (
        <EditButton href={`${pathOf('internetGateway', Id)}/attach`}>Attach to VPC</EditButton>
      );
    }}
    summary={({ Attachments }) => [
      { label: 'State', value: Attachments?.length ? 'Attached' : 'Detached' },
      ...(Attachments?.[0] ? [inVpc(Attachments[0].VpcId)] : []),
    ]}
    tabs={() => []}
  />
);

export const NatGatewayDetail = () => (
  <ResourceDetail
    kind="natGateway"
    summary={(nat) => [
      { label: 'State', value: <State>{nat.State}</State> },
      ...(nat.FailureMessage ? [{ label: 'Problem', value: nat.FailureMessage }] : []),
      {
        label: 'Connectivity type',
        value: nat.ConnectivityType === 'private' ? 'Private' : 'Public',
      },
      { label: 'Public IPv4 address', value: nat.NatGatewayAddresses?.[0]?.PublicIp ?? '-' },
      { label: 'Private IPv4 address', value: nat.NatGatewayAddresses?.[0]?.PrivateIp ?? '-' },
      inVpc(nat.VpcId),
      { label: 'Subnet', value: <ResourceLink kind="subnet" id={nat.SubnetId} /> },
      { label: 'Created', value: formatDate(nat.CreateTime) },
    ]}
    tabs={() => []}
  />
);

export const SecurityGroupDetail = () => (
  <ResourceDetail
    kind="securityGroup"
    summary={(group) => [
      { label: 'Description', value: group.Description },
      inVpc(group.VpcId),
      { label: 'Name tag', value: group.Name || '-' },
    ]}
    tabs={({ Id }) => [
      {
        id: 'inbound',
        label: 'Inbound rules',
        content: <GroupRules groupId={Id} egress={false} />,
      },
      { id: 'outbound', label: 'Outbound rules', content: <GroupRules groupId={Id} egress /> },
    ]}
  />
);

export const NetworkAclDetail = () => (
  <ResourceDetail
    kind="networkAcl"
    summary={(acl) => [
      inVpc(acl.VpcId),
      { label: 'Default', value: acl.IsDefault ? 'Yes' : 'No' },
      {
        label: 'Associated subnets',
        value: acl.Associations?.length
          ? acl.Associations.map(({ SubnetId }) => (
              <div key={SubnetId}>
                <ResourceLink kind="subnet" id={SubnetId} />
              </div>
            ))
          : '-',
      },
    ]}
    tabs={({ Id }) => [
      { id: 'inbound', label: 'Inbound rules', content: <AclSide id={Id} egress={false} /> },
      { id: 'outbound', label: 'Outbound rules', content: <AclSide id={Id} egress /> },
    ]}
  />
);
function AclSide({ id, egress }: { id: string; egress: boolean }) {
  const acl = useResource('networkAcl', id);
  return (
    <AclRules
      aclId={id}
      egress={egress}
      entries={{ ...acl, data: acl.data?.Entries ?? [] } as never}
    />
  );
}
