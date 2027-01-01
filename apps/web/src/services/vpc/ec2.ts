import {
  ec2Inputs,
  type Address,
  type Ec2Input,
  type Ec2Operation,
  type Ec2Outputs,
  type Ec2ResourceType,
  type InternetGateway,
  type NatGateway,
  type NetworkAcl,
  type RouteTable,
  type SecurityGroup,
  type Subnet,
  type Tag,
  type Vpc,
  type Image,
  type Instance,
  type KeyPair,
  type Snapshot,
  type Volume,
} from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';
import { callAws } from '../../api.ts';
import type { Command, Runner, Step } from '../../commands.ts';
import { useRegion } from '../../preferences.ts';
import { revokeRules } from './rows.ts';

type Output<Name extends Ec2Operation> = Name extends keyof Ec2Outputs ? Ec2Outputs[Name] : object;

export function callEc2<Name extends Ec2Operation>(
  operation: Name,
  region: string,
  input: Ec2Input<Name>,
  signal?: AbortSignal,
): Promise<Output<Name>> {
  return callAws<Output<Name>>('ec2', operation, region, input, signal);
}
export const command = <Name extends Ec2Operation>(
  operation: Name,
  input: Ec2Input<Name>,
): Command => ({ operation, input });

export const ec2Key = ['ec2'];
/** Changes go to the Region chosen in the top navigation. */
export function useRunner(): Runner {
  const [region] = useRegion();
  return { service: 'ec2', region: region ?? '', key: ec2Key, inputs: ec2Inputs };
}

interface Resources {
  vpc: Vpc;
  subnet: Subnet;
  routeTable: RouteTable;
  internetGateway: InternetGateway;
  natGateway: NatGateway;
  address: Address;
  securityGroup: SecurityGroup;
  networkAcl: NetworkAcl;
  instance: Instance;
  volume: Volume;
  snapshot: Snapshot;
  image: Image;
  keyPair: KeyPair;
}
export type Kind = keyof Resources;
/** Id and Name are added here, so every kind can be listed and linked the same way. */
export type Resource<K extends Kind> = Resources[K] & { Id: string; Name: string };

interface KindInfo {
  describe: Ec2Operation;
  /** Where the answer holds the list. */
  list: string;
  /** The field with the ID, in answers and in requests. */
  id: string;
  /** The filters that find one resource, and the resources of one VPC. */
  idFilter: string;
  vpcFilter: string;
  remove: Ec2Operation;
  type: Ec2ResourceType;
  path: string;
  /** The service whose pages show it. VPC when left out. */
  service?: 'ec2';
  title: string;
  singular: string;
  plural: string;
}
export const kinds: Record<Kind, KindInfo> = {
  vpc: {
    describe: 'DescribeVpcs',
    list: 'Vpcs',
    id: 'VpcId',
    idFilter: 'vpc-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteVpc',
    type: 'vpc',
    path: 'vpcs',
    title: 'Your VPCs',
    singular: 'VPC',
    plural: 'VPCs',
  },
  subnet: {
    describe: 'DescribeSubnets',
    list: 'Subnets',
    id: 'SubnetId',
    idFilter: 'subnet-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteSubnet',
    type: 'subnet',
    path: 'subnets',
    title: 'Subnets',
    singular: 'subnet',
    plural: 'subnets',
  },
  routeTable: {
    describe: 'DescribeRouteTables',
    list: 'RouteTables',
    id: 'RouteTableId',
    idFilter: 'route-table-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteRouteTable',
    type: 'route-table',
    path: 'route-tables',
    title: 'Route tables',
    singular: 'route table',
    plural: 'route tables',
  },
  internetGateway: {
    describe: 'DescribeInternetGateways',
    list: 'InternetGateways',
    id: 'InternetGatewayId',
    idFilter: 'internet-gateway-id',
    vpcFilter: 'attachment.vpc-id',
    remove: 'DeleteInternetGateway',
    type: 'internet-gateway',
    path: 'internet-gateways',
    title: 'Internet gateways',
    singular: 'internet gateway',
    plural: 'internet gateways',
  },
  natGateway: {
    describe: 'DescribeNatGateways',
    list: 'NatGateways',
    id: 'NatGatewayId',
    idFilter: 'nat-gateway-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteNatGateway',
    type: 'natgateway',
    path: 'nat-gateways',
    title: 'NAT gateways',
    singular: 'NAT gateway',
    plural: 'NAT gateways',
  },
  address: {
    describe: 'DescribeAddresses',
    list: 'Addresses',
    id: 'AllocationId',
    idFilter: 'allocation-id',
    vpcFilter: 'vpc-id',
    remove: 'ReleaseAddress',
    type: 'elastic-ip',
    path: 'elastic-ips',
    title: 'Elastic IP addresses',
    singular: 'Elastic IP address',
    plural: 'Elastic IP addresses',
  },
  securityGroup: {
    describe: 'DescribeSecurityGroups',
    list: 'SecurityGroups',
    id: 'GroupId',
    idFilter: 'group-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteSecurityGroup',
    type: 'security-group',
    path: 'security-groups',
    title: 'Security groups',
    singular: 'security group',
    plural: 'security groups',
  },
  networkAcl: {
    describe: 'DescribeNetworkAcls',
    list: 'NetworkAcls',
    id: 'NetworkAclId',
    idFilter: 'network-acl-id',
    vpcFilter: 'vpc-id',
    remove: 'DeleteNetworkAcl',
    type: 'network-acl',
    path: 'network-acls',
    title: 'Network ACLs',
    singular: 'network ACL',
    plural: 'network ACLs',
  },
  instance: {
    describe: 'DescribeInstances',
    list: 'Reservations',
    id: 'InstanceId',
    idFilter: 'instance-id',
    vpcFilter: 'vpc-id',
    remove: 'TerminateInstances',
    type: 'instance',
    path: 'instances',
    service: 'ec2',
    title: 'Instances',
    singular: 'instance',
    plural: 'instances',
  },
  volume: {
    describe: 'DescribeVolumes',
    list: 'Volumes',
    id: 'VolumeId',
    idFilter: 'volume-id',
    vpcFilter: '',
    remove: 'DeleteVolume',
    type: 'volume',
    path: 'volumes',
    service: 'ec2',
    title: 'Volumes',
    singular: 'volume',
    plural: 'volumes',
  },
  snapshot: {
    describe: 'DescribeSnapshots',
    list: 'Snapshots',
    id: 'SnapshotId',
    idFilter: 'snapshot-id',
    vpcFilter: '',
    remove: 'DeleteSnapshot',
    type: 'snapshot',
    path: 'snapshots',
    service: 'ec2',
    title: 'Snapshots',
    singular: 'snapshot',
    plural: 'snapshots',
  },
  image: {
    describe: 'DescribeImages',
    list: 'Images',
    id: 'ImageId',
    idFilter: 'image-id',
    vpcFilter: '',
    remove: 'DeregisterImage',
    type: 'image',
    path: 'images',
    service: 'ec2',
    title: 'Amazon Machine Images (AMIs)',
    singular: 'AMI',
    plural: 'AMIs',
  },
  keyPair: {
    describe: 'DescribeKeyPairs',
    list: 'KeyPairs',
    id: 'KeyPairId',
    idFilter: 'key-pair-id',
    vpcFilter: '',
    remove: 'DeleteKeyPair',
    type: 'key-pair',
    path: 'key-pairs',
    service: 'ec2',
    title: 'Key pairs',
    singular: 'key pair',
    plural: 'key pairs',
  },
};

export const pathOf = (kind: Kind, id: string) =>
  `/${kinds[kind].service ?? 'vpc'}/${kinds[kind].path}/${id}`;
export const nameTag = (tags: Tag[] | undefined) =>
  tags?.find(({ Key }) => Key === 'Name')?.Value ?? '';

/** "web (sg-0123abcd)", or only the ID when there is no name. */
export function label(resource: { Id: string; Name: string; GroupName?: string }) {
  const name = resource.GroupName ?? resource.Name;
  return name ? `${name} (${resource.Id})` : resource.Id;
}

/** Filtering and sorting cover the whole list, so this follows every page of results. */
async function describe<K extends Kind>(
  kind: K,
  region: string,
  filter?: [name: string, value: string],
  signal?: AbortSignal,
): Promise<Resource<K>[]> {
  const { describe: operation, list, id } = kinds[kind];
  const filters = filter && [{ Name: filter[0], Values: [filter[1]] }];
  const items: Resource<K>[] = [];
  let NextToken: string | undefined;
  do {
    const page = await callAws<Record<string, unknown> & { NextToken?: string }>(
      'ec2',
      operation,
      region,
      {
        // The one operation with a name of its own for filters.
        ...(filters && { [kind === 'natGateway' ? 'Filter' : 'Filters']: filters }),
        // Without this, AWS also lists every public snapshot.
        ...(kind === 'snapshot' && { OwnerIds: ['self'] }),
        ...(NextToken && { NextToken }),
      },
      signal,
    );
    const found = (page[list] ?? []) as Record<string, unknown>[];
    const flat =
      kind === 'instance'
        ? found.flatMap(({ OwnerId, Instances }) =>
            (Instances as object[]).map((instance) => ({ ...instance, OwnerId })),
          )
        : found;
    for (const item of flat as (Record<string, unknown> & { Tags?: Tag[] })[]) {
      // These two have a name of their own.
      const own = kind === 'keyPair' ? item.KeyName : kind === 'image' ? item.Name : undefined;
      const Name = own ?? nameTag(item.Tags);
      items.push({ ...item, Id: item[id], Name } as unknown as Resource<K>);
    }
    NextToken = page.NextToken;
  } while (NextToken);
  return items;
}

const changing = (items: object[] | undefined) =>
  items?.some((item) => {
    const state = 'State' in item ? (item.State as string | { Name: string }) : '';
    return /^(pending|creating|stopping|shutting-down|deleting)$/.test(
      typeof state === 'string' ? state : state.Name,
    );
  });

/** All resources of a kind in the Region, or only those a filter finds. */
export function useResources<K extends Kind>(
  kind: K,
  filter?: [name: string, value: string],
  enabled = true,
) {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...ec2Key, region, kind, filter ?? 'all'],
    queryFn: ({ signal }) => describe(kind, region!, filter, signal),
    enabled: enabled && region !== undefined,
    // Only while something is being created or deleted. Hidden tabs do not poll.
    refetchInterval: ({ state }) => (changing(state.data) ? 5_000 : false),
  });
}
export const useInVpc = <K extends Kind>(kind: K, vpcId: string | undefined) =>
  useResources(kind, vpcId === undefined ? undefined : [kinds[kind].vpcFilter, vpcId]);

/** One resource. The data is null when the Region has none with this ID. */
export function useResource<K extends Kind>(kind: K, id: string) {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...ec2Key, region, kind, 'one', id],
    queryFn: async ({ signal }) =>
      (await describe(kind, region!, [kinds[kind].idFilter, id], signal))[0] ?? null,
    enabled: region !== undefined,
    refetchInterval: ({ state }) =>
      changing(state.data ? [state.data] : undefined) ? 5_000 : false,
  });
}

/** Why a resource cannot be deleted now. AWS and the emulator would refuse, or should. */
export function whyNotDelete(kind: Kind, item: Resource<Kind>): string | undefined {
  if (kind === 'routeTable') {
    const { Associations = [] } = item as Resource<'routeTable'>;
    if (Associations.some(({ Main }) => Main)) return 'This is the main route table of its VPC.';
    // Floci deletes a table that is in use, which AWS never does.
    if (Associations.length) return 'Remove its subnet associations first.';
  }
  if (kind === 'internetGateway' && (item as Resource<'internetGateway'>).Attachments?.length) {
    return 'Detach the internet gateway from its VPC first.';
  }
  if (kind === 'securityGroup' && (item as Resource<'securityGroup'>).GroupName === 'default') {
    return 'The default security group is deleted with its VPC.';
  }
  if (kind === 'networkAcl') {
    const { IsDefault, Associations } = item as Resource<'networkAcl'>;
    if (IsDefault) return 'The default network ACL is deleted with its VPC.';
    if (Associations?.length) return 'Give its subnets another network ACL first.';
  }
  if (kind === 'volume' && (item as Resource<'volume'>).State === 'in-use') {
    return 'Detach the volume from its instance first.';
  }
  if (kind === 'address' && (item as Resource<'address'>).AssociationId) {
    return 'The address is in use.';
  }
  if (kind === 'natGateway' && /^delet/.test((item as Resource<'natGateway'>).State)) {
    return 'The NAT gateway is already being deleted.';
  }
  return undefined;
}

const remove = (kind: Kind, item: Resource<Kind>): Step => ({
  operation: kinds[kind].remove,
  input: { [kinds[kind].id]: item.Id },
  text: `${kind === 'address' ? 'Release' : 'Delete'} ${kinds[kind].singular} ${label(item)}`,
});

/**
 * Like the AWS console, deleting a VPC also deletes what belongs to it, but every step is shown
 * first. Anything with a network interface must be gone before, such as NAT gateways.
 */
export async function planDeletion<K extends Kind>(
  kind: K,
  item: Resource<K>,
  region: string,
  signal: AbortSignal,
): Promise<Step[]> {
  if (kind === 'subnet') return planSubnet(item as Resource<'subnet'>, region, signal);
  if (kind !== 'vpc') return [remove(kind, item)];
  const inVpc = <Part extends Kind>(part: Part) =>
    describe(part, region, [kinds[part].vpcFilter, item.Id], signal);
  const [interfaces, subnets, tables, gateways, groups, acls] = await Promise.all([
    callEc2(
      'DescribeNetworkInterfaces',
      region,
      { Filters: [{ Name: 'vpc-id', Values: [item.Id] }] },
      signal,
    ),
    inVpc('subnet'),
    inVpc('routeTable'),
    inVpc('internetGateway'),
    inVpc('securityGroup'),
    inVpc('networkAcl'),
  ]);
  const used = interfaces.NetworkInterfaces ?? [];
  if (used.length) {
    throw new Error(
      `The VPC is still in use. Delete these first, then try again: ${used
        .map((one) => one.Description || one.NetworkInterfaceId)
        .join(', ')}.`,
    );
  }

  const steps: Step[] = [];
  for (const gateway of gateways) {
    steps.push({
      ...command('DetachInternetGateway', { InternetGatewayId: gateway.Id, VpcId: item.Id }),
      text: `Detach internet gateway ${label(gateway)}`,
    });
    steps.push(remove('internetGateway', gateway));
  }
  steps.push(...moveToDefaultAcl(acls), ...subnets.map((subnet) => remove('subnet', subnet)));
  for (const table of tables) {
    if (!table.Associations?.some(({ Main }) => Main)) steps.push(remove('routeTable', table));
  }
  for (const acl of acls) if (!acl.IsDefault) steps.push(remove('networkAcl', acl));
  steps.push(...(await revokeReferences(groups, region, signal)));
  for (const group of groups) {
    if (group.GroupName !== 'default') steps.push(remove('securityGroup', group));
  }
  steps.push(remove('vpc', item));
  return steps;
}

/**
 * Floci keeps a subnet's links to its route table and network ACL after the subnet is gone, and then
 * neither the ACL nor the VPC can be deleted. Removing the links first is also fine for AWS.
 */
async function planSubnet(
  subnet: Resource<'subnet'>,
  region: string,
  signal: AbortSignal,
): Promise<Step[]> {
  const [tables, acls] = await Promise.all([
    describe('routeTable', region, ['vpc-id', subnet.VpcId], signal),
    describe('networkAcl', region, ['vpc-id', subnet.VpcId], signal),
  ]);
  const links = tables.flatMap((table) =>
    (table.Associations ?? [])
      .filter(({ SubnetId }) => SubnetId === subnet.Id)
      .map((link) => ({
        ...command('DisassociateRouteTable', { AssociationId: link.RouteTableAssociationId }),
        text: `Disassociate route table ${label(table)}`,
      })),
  );
  return [...links, ...moveToDefaultAcl(acls, subnet.Id), remove('subnet', subnet)];
}

/** Moves subnets, or only one of them, from other network ACLs to the default one. */
function moveToDefaultAcl(acls: Resource<'networkAcl'>[], only?: string): Step[] {
  const fallback = acls.find(({ IsDefault }) => IsDefault);
  if (!fallback) return [];
  return acls
    .filter((acl) => acl !== fallback)
    .flatMap((acl) => acl.Associations ?? [])
    .filter(({ SubnetId }) => only === undefined || SubnetId === only)
    .map(({ SubnetId, NetworkAclAssociationId }) => ({
      ...command('ReplaceNetworkAclAssociation', {
        AssociationId: NetworkAclAssociationId,
        NetworkAclId: fallback.Id,
      }),
      text: `Move subnet ${SubnetId} to the default network ACL`,
    }));
}

/** A group cannot be deleted while a rule of another group refers to it. */
async function revokeReferences(
  groups: Resource<'securityGroup'>[],
  region: string,
  signal: AbortSignal,
): Promise<Step[]> {
  const steps: Step[] = [];
  for (const group of groups) {
    const rules = (await listRules(group.Id, region, signal)).filter(
      ({ ReferencedGroupInfo }) => ReferencedGroupInfo && ReferencedGroupInfo.GroupId !== group.Id,
    );
    for (const egress of [false, true]) {
      const ids = rules
        .filter(({ IsEgress }) => IsEgress === egress)
        .map((rule) => rule.SecurityGroupRuleId);
      if (!ids.length) continue;
      steps.push({
        ...revokeRules(group.Id, egress, ids),
        text: `Delete rules of security group ${label(group)} that refer to other groups`,
      });
    }
  }
  return steps;
}

async function listRules(groupId: string, region: string, signal: AbortSignal) {
  const rules = [];
  let NextToken: string | undefined;
  do {
    const page: Ec2Outputs['DescribeSecurityGroupRules'] = await callEc2(
      'DescribeSecurityGroupRules',
      region,
      { Filters: [{ Name: 'group-id', Values: [groupId] }], ...(NextToken && { NextToken }) },
      signal,
    );
    rules.push(...(page.SecurityGroupRules ?? []));
    NextToken = page.NextToken;
  } while (NextToken);
  return rules;
}
export function useRules(groupId: string) {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...ec2Key, region, 'rules', groupId],
    queryFn: ({ signal }) => listRules(groupId, region!, signal),
    enabled: region !== undefined,
  });
}

export function useEc2<Name extends Ec2Operation>(operation: Name, input: Ec2Input<Name>) {
  const [region] = useRegion();
  return useQuery({
    queryKey: [...ec2Key, region, operation, input],
    queryFn: ({ signal }) => callEc2(operation, region!, input, signal),
    enabled: region !== undefined,
  });
}
