import {
  regionHeader,
  type ApiErrorBody,
  type Ec2Input,
  type Ec2Operation,
  type Ec2Outputs,
} from '@awsome/shared';
import { afterEach, expect, test } from 'vitest';
import { createApp } from '../../../../apps/server/src/app.ts';
import { loadConfig } from '../../../../apps/server/src/config.ts';

const app = createApp(loadConfig([], process.env)!);
const cleanups: (() => Promise<unknown>)[] = [];

async function call(operation: Ec2Operation, input: object, region = 'eu-west-1') {
  const response = await app.request(`/api/ec2/${operation}`, {
    method: 'POST',
    body: JSON.stringify(input),
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      [regionHeader]: region,
    },
  });
  return { status: response.status, body: (await response.json()) as unknown };
}
/** Runs an operation that must succeed. */
async function ok<Name extends Ec2Operation>(name: Name, input: Ec2Input<Name>, region?: string) {
  const { status, body } = await call(name, input, region);
  expect([name, status, body]).toEqual([name, 200, expect.anything()]);
  return body as Name extends keyof Ec2Outputs ? Ec2Outputs[Name] : object;
}
const code = async (name: Ec2Operation, input: object) =>
  ((await call(name, input)).body as ApiErrorBody).error.code;

/** Removes what a test made, newest first, whether or not the test got that far. */
function cleanup<Name extends Ec2Operation>(name: Name, input: Ec2Input<Name>) {
  cleanups.push(() => call(name, input));
}
afterEach(async () => {
  for (const run of cleanups.splice(0).reverse()) await run();
});

const Tags = [{ Key: 'Name', Value: 'awsome-test' }];
const where = (Name: string, value: string) => ({ Filters: [{ Name, Values: [value] }] });

async function createVpc() {
  const { Vpc } = await ok('CreateVpc', {
    CidrBlock: '10.9.0.0/16',
    TagSpecifications: [{ ResourceType: 'vpc', Tags }],
  });
  cleanup('DeleteVpc', { VpcId: Vpc.VpcId });
  return Vpc.VpcId;
}
async function createSubnet(VpcId: string, CidrBlock = '10.9.1.0/24') {
  const { Subnet } = await ok('CreateSubnet', {
    VpcId,
    CidrBlock,
    AvailabilityZone: 'eu-west-1a',
    TagSpecifications: [{ ResourceType: 'subnet', Tags }],
  });
  cleanup('DeleteSubnet', { SubnetId: Subnet.SubnetId });
  return Subnet.SubnetId;
}
async function createGateway(VpcId: string) {
  const { InternetGateway } = await ok('CreateInternetGateway', {
    TagSpecifications: [{ ResourceType: 'internet-gateway', Tags }],
  });
  const { InternetGatewayId } = InternetGateway;
  cleanup('DeleteInternetGateway', { InternetGatewayId });
  await ok('AttachInternetGateway', { InternetGatewayId, VpcId });
  cleanup('DetachInternetGateway', { InternetGatewayId, VpcId });
  return InternetGatewayId;
}

test('creates, changes, tags and deletes VPCs in one region', async () => {
  const VpcId = await createVpc();
  const find = async (region?: string) =>
    (await ok('DescribeVpcs', where('vpc-id', VpcId), region)).Vpcs ?? [];
  expect(await find()).toMatchObject([{ CidrBlock: '10.9.0.0/16', IsDefault: false, Tags }]);
  expect(await find('us-east-1')).toEqual([]);

  await ok('ModifyVpcAttribute', { VpcId, EnableDnsHostnames: { Value: true } });
  await ok('ModifyVpcAttribute', { VpcId, EnableDnsSupport: { Value: false } });
  expect(
    await ok('DescribeVpcAttribute', { VpcId, Attribute: 'enableDnsHostnames' }),
  ).toMatchObject({ EnableDnsHostnames: { Value: true } });
  expect(await ok('DescribeVpcAttribute', { VpcId, Attribute: 'enableDnsSupport' })).toMatchObject({
    EnableDnsSupport: { Value: false },
  });

  await ok('CreateTags', { Resources: [VpcId], Tags: [{ Key: 'env', Value: '' }] });
  await ok('DeleteTags', { Resources: [VpcId], Tags: [{ Key: 'Name' }] });
  expect((await find())[0]?.Tags).toEqual([{ Key: 'env', Value: '' }]);

  // The emulator would accept this one.
  expect(await code('CreateVpc', { CidrBlock: 'nope' })).toBe('ValidationError');
  await ok('DeleteVpc', { VpcId });
  expect(await find()).toEqual([]);
});

test('creates subnets and refuses ranges that do not fit', async () => {
  const VpcId = await createVpc();
  const SubnetId = await createSubnet(VpcId);
  expect((await ok('DescribeAvailabilityZones', {})).AvailabilityZones).toContainEqual(
    expect.objectContaining({ ZoneName: 'eu-west-1a' }),
  );
  await ok('ModifySubnetAttribute', { SubnetId, MapPublicIpOnLaunch: { Value: true } });
  expect((await ok('DescribeSubnets', where('vpc-id', VpcId))).Subnets).toMatchObject([
    { SubnetId, CidrBlock: '10.9.1.0/24', MapPublicIpOnLaunch: true, AvailableIpAddressCount: 251 },
  ]);
  expect(await code('CreateSubnet', { VpcId, CidrBlock: '10.9.1.0/25' })).toBe(
    'InvalidSubnet.Conflict',
  );
  expect(await code('CreateSubnet', { VpcId, CidrBlock: '10.1.0.0/24' })).toBe(
    'InvalidSubnet.Range',
  );
  expect(await code('DeleteVpc', { VpcId })).toBe('DependencyViolation');
});

test('routes subnets through an internet gateway', async () => {
  const VpcId = await createVpc();
  const SubnetId = await createSubnet(VpcId);
  const GatewayId = await createGateway(VpcId);
  expect(
    (await ok('DescribeInternetGateways', where('attachment.vpc-id', VpcId))).InternetGateways,
  ).toMatchObject([{ InternetGatewayId: GatewayId, Attachments: [{ VpcId }] }]);
  expect(await code('DeleteInternetGateway', { InternetGatewayId: GatewayId })).toBe(
    'DependencyViolation',
  );

  const tables: string[] = [];
  for (let i = 0; i < 2; i++) {
    const { RouteTable } = await ok('CreateRouteTable', {
      VpcId,
      TagSpecifications: [{ ResourceType: 'route-table', Tags }],
    });
    tables.push(RouteTable.RouteTableId);
    cleanup('DeleteRouteTable', { RouteTableId: RouteTable.RouteTableId });
  }
  const [RouteTableId, other] = tables as [string, string];
  const table = async (value: string) =>
    (await ok('DescribeRouteTables', where('route-table-id', value))).RouteTables![0]!;

  const route = { RouteTableId, DestinationCidrBlock: '0.0.0.0/0' };
  await ok('CreateRoute', { ...route, GatewayId });
  expect(await code('CreateRoute', { ...route, GatewayId })).toBe('RouteAlreadyExists');
  expect((await table(RouteTableId)).Routes).toMatchObject([
    { DestinationCidrBlock: '10.9.0.0/16', GatewayId: 'local' },
    { DestinationCidrBlock: '0.0.0.0/0', GatewayId, State: 'active' },
  ]);

  const { AssociationId } = await ok('AssociateRouteTable', { RouteTableId, SubnetId });
  // Floci lacks ReplaceRouteTableAssociation, so the console changes a table in these two steps.
  await ok('DisassociateRouteTable', { AssociationId });
  const second = await ok('AssociateRouteTable', { RouteTableId: other, SubnetId });
  expect((await table(RouteTableId)).Associations).toEqual([]);
  expect((await table(other)).Associations).toMatchObject([{ SubnetId, Main: false }]);
  await ok('DisassociateRouteTable', { AssociationId: second.AssociationId });
  expect((await table(other)).Associations).toEqual([]);

  await ok('DeleteRoute', route);
  expect((await table(RouteTableId)).Routes).toHaveLength(1);
  await ok('DeleteRouteTable', { RouteTableId });
  await ok('DetachInternetGateway', { InternetGatewayId: GatewayId, VpcId });
  await ok('DeleteInternetGateway', { InternetGatewayId: GatewayId });
});

test('runs a NAT gateway with an Elastic IP address', async () => {
  const VpcId = await createVpc();
  const SubnetId = await createSubnet(VpcId);
  const { AllocationId, PublicIp } = await ok('AllocateAddress', {
    Domain: 'vpc',
    TagSpecifications: [{ ResourceType: 'elastic-ip', Tags }],
  });
  cleanup('ReleaseAddress', { AllocationId });
  const { NatGateway } = await ok('CreateNatGateway', {
    SubnetId,
    ConnectivityType: 'public',
    AllocationId,
    TagSpecifications: [{ ResourceType: 'natgateway', Tags }],
  });
  const { NatGatewayId } = NatGateway;
  cleanup('DeleteNatGateway', { NatGatewayId });
  const { Filters: Filter } = where('vpc-id', VpcId);
  const gateways = async () => (await ok('DescribeNatGateways', { Filter })).NatGateways ?? [];
  expect(await gateways()).toMatchObject([
    { NatGatewayId, State: 'available', NatGatewayAddresses: [{ AllocationId, PublicIp }] },
  ]);
  const address = async () =>
    (await ok('DescribeAddresses', where('allocation-id', AllocationId))).Addresses;
  expect((await address())?.[0]?.AssociationId).toBeDefined();
  expect(await code('ReleaseAddress', { AllocationId })).toMatch(/InUse|DependencyViolation/);
  expect(
    (await ok('DescribeNetworkInterfaces', where('vpc-id', VpcId))).NetworkInterfaces,
  ).toMatchObject([{ InterfaceType: 'nat_gateway' }]);
  expect(await code('DeleteSubnet', { SubnetId })).toBe('DependencyViolation');

  const { RouteTable } = await ok('CreateRouteTable', { VpcId });
  const { RouteTableId } = RouteTable;
  cleanup('DeleteRouteTable', { RouteTableId });
  await ok('CreateRoute', { RouteTableId, DestinationCidrBlock: '0.0.0.0/0', NatGatewayId });

  await ok('DeleteNatGateway', { NatGatewayId });
  // AWS keeps showing a deleted gateway for a while. Floci drops it at once.
  expect((await gateways()).every(({ State }) => State !== 'available')).toBe(true);
  await ok('ReleaseAddress', { AllocationId });
  expect(await address()).toEqual([]);
});

test('manages security groups and their rules', async () => {
  const VpcId = await createVpc();
  const input = { VpcId, GroupName: 'web', Description: 'Web servers' };
  const { GroupId } = await ok('CreateSecurityGroup', {
    ...input,
    TagSpecifications: [{ ResourceType: 'security-group', Tags }],
  });
  cleanup('DeleteSecurityGroup', { GroupId });
  expect(await code('CreateSecurityGroup', input)).toBe('InvalidGroup.Duplicate');
  const { SecurityGroups = [] } = await ok('DescribeSecurityGroups', where('vpc-id', VpcId));
  expect(SecurityGroups.map(({ GroupName }) => GroupName).sort()).toEqual(['default', 'web']);

  const IpPermissions = [
    {
      IpProtocol: 'tcp',
      FromPort: 443,
      ToPort: 443,
      IpRanges: [{ CidrIp: '0.0.0.0/0', Description: 'web' }],
    },
    { IpProtocol: 'tcp', FromPort: 22, ToPort: 22, UserIdGroupPairs: [{ GroupId }] },
    { IpProtocol: 'icmpv6', FromPort: -1, ToPort: -1, Ipv6Ranges: [{ CidrIpv6: '::/0' }] },
  ];
  await ok('AuthorizeSecurityGroupIngress', { GroupId, IpPermissions });
  await ok('AuthorizeSecurityGroupEgress', { GroupId, IpPermissions: [IpPermissions[0]!] });
  expect(await code('AuthorizeSecurityGroupIngress', { GroupId, IpPermissions })).toBe(
    'InvalidPermission.Duplicate',
  );
  const rules = async (egress: boolean) =>
    (
      (await ok('DescribeSecurityGroupRules', where('group-id', GroupId))).SecurityGroupRules ?? []
    ).filter(({ IsEgress }) => IsEgress === egress);
  const inbound = await rules(false);
  expect(inbound).toHaveLength(3);
  expect(inbound).toContainEqual(
    expect.objectContaining({ CidrIpv4: '0.0.0.0/0', FromPort: 443, Description: 'web' }),
  );
  const ids = (list: typeof inbound) => list.map((rule) => rule.SecurityGroupRuleId);
  await ok('RevokeSecurityGroupIngress', { GroupId, SecurityGroupRuleIds: ids(inbound) });
  await ok('RevokeSecurityGroupEgress', { GroupId, SecurityGroupRuleIds: ids(await rules(true)) });
  expect([...(await rules(false)), ...(await rules(true))]).toEqual([]);
  await ok('DeleteSecurityGroup', { GroupId });
});

test('manages network ACLs, their rules and subnets', async () => {
  const VpcId = await createVpc();
  const SubnetId = await createSubnet(VpcId);
  const { NetworkAcl } = await ok('CreateNetworkAcl', {
    VpcId,
    TagSpecifications: [{ ResourceType: 'network-acl', Tags }],
  });
  const { NetworkAclId } = NetworkAcl;
  cleanup('DeleteNetworkAcl', { NetworkAclId });
  const entries = async () =>
    (
      (await ok('DescribeNetworkAcls', where('network-acl-id', NetworkAclId))).NetworkAcls![0]!
        .Entries ?? []
    ).filter(({ RuleNumber }) => RuleNumber < 32_767);

  const entry = {
    NetworkAclId,
    RuleNumber: 100,
    Protocol: '6',
    RuleAction: 'allow' as const,
    Egress: false,
    CidrBlock: '0.0.0.0/0',
    PortRange: { From: 80, To: 81 },
  };
  await ok('CreateNetworkAclEntry', entry);
  await ok('CreateNetworkAclEntry', {
    NetworkAclId,
    RuleNumber: 100,
    Protocol: '1',
    RuleAction: 'deny',
    Egress: true,
    CidrBlock: '10.0.0.0/8',
    Icmp: { Type: -1, Code: -1 },
  });
  expect(await code('CreateNetworkAclEntry', entry)).toBe('NetworkAclEntryAlreadyExists');
  expect(await entries()).toHaveLength(2);
  await ok('ReplaceNetworkAclEntry', { ...entry, RuleAction: 'deny' });
  expect((await entries()).find(({ Egress }) => !Egress)).toMatchObject({
    RuleAction: 'deny',
    PortRange: { From: 80, To: 81 },
  });
  await ok('DeleteNetworkAclEntry', { NetworkAclId, RuleNumber: 100, Egress: false });
  expect(await entries()).toMatchObject([{ Egress: true }]);

  const { NetworkAcls = [] } = await ok(
    'DescribeNetworkAcls',
    where('association.subnet-id', SubnetId),
  );
  const [before] = NetworkAcls;
  expect(before?.IsDefault).toBe(true);
  const { NewAssociationId } = await ok('ReplaceNetworkAclAssociation', {
    AssociationId: before!.Associations!.find((link) => link.SubnetId === SubnetId)!
      .NetworkAclAssociationId,
    NetworkAclId,
  });
  expect(await code('DeleteNetworkAcl', { NetworkAclId })).toBe('DependencyViolation');
  await ok('ReplaceNetworkAclAssociation', {
    AssociationId: NewAssociationId,
    NetworkAclId: before!.NetworkAclId,
  });
  await ok('DeleteNetworkAcl', { NetworkAclId });
});
