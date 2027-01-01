import { tag, tagSet, type Tag } from './tags.ts';
import { z } from './zod.ts';

const id = (prefix: string, what: string) =>
  z.string().regex(new RegExp(`^${prefix}-[0-9a-f]{8,17}$`), `Choose ${what}.`);
const VpcId = id('vpc', 'a VPC');
const SubnetId = id('subnet', 'a subnet');
const RouteTableId = id('rtb', 'a route table');
const InternetGatewayId = id('igw', 'an internet gateway');
const NatGatewayId = id('nat', 'a NAT gateway');
const GroupId = id('sg', 'a security group');
const NetworkAclId = id('acl', 'a network ACL');
const AllocationId = id('eipalloc', 'an Elastic IP address');
const AssociationId = z.string().regex(/^(rtb|acl)assoc-[0-9a-f]{8,17}$/, 'Unknown association.');

const ipv4 = z.cidrv4('Enter an IPv4 CIDR block, such as 10.0.0.0/16.');
const ipv6 = z.cidrv6('Enter an IPv6 CIDR block, such as 2001:db8::/32.');
/** AWS allows blocks from /16 to /28 for VPCs and subnets. The emulator does not always check. */
const networkCidr = ipv4.refine((cidr) => {
  const size = Number(cidr.split('/')[1]);
  return size >= 16 && size <= 28;
}, 'The size of the CIDR block must be between /16 and /28.');

export const ec2Tags = tagSet(50);
export type Ec2ResourceType =
  | 'vpc'
  | 'subnet'
  | 'route-table'
  | 'internet-gateway'
  | 'natgateway'
  | 'elastic-ip'
  | 'security-group'
  | 'network-acl';
const tagsFor = (type: Ec2ResourceType) =>
  z
    .array(z.strictObject({ ResourceType: z.literal(type), Tags: ec2Tags.min(1) }))
    .length(1)
    .optional();

const filters = z
  .array(
    z.strictObject({
      Name: z.string().min(1).max(128),
      Values: z.array(z.string().min(1).max(256)).min(1).max(200),
    }),
  )
  .max(50)
  .optional();
const NextToken = z.string().min(1).optional();
const list = z.strictObject({ Filters: filters, NextToken });

const groupText = (what: string) =>
  z
    .string()
    .max(255, `The ${what} must be at most 255 characters.`)
    .regex(
      /^[\w .:/()#,@[\]+=&;{}!$*-]*$/,
      `The ${what} can contain only letters, numbers, spaces and ._-:/()#,@[]+=&;{}!$*`,
    );
const port = z.int().min(0, 'A port is at least 0.').max(65_535, 'A port is at most 65535.');

const permission = z
  .strictObject({
    IpProtocol: z.union([
      z.enum(['-1', 'tcp', 'udp', 'icmp', 'icmpv6']),
      z.string().regex(/^\d{1,3}$/, 'Choose a protocol.'),
    ]),
    FromPort: z.int().min(-1).max(65_535, 'A port is at most 65535.').optional(),
    ToPort: z.int().min(-1).max(65_535, 'A port is at most 65535.').optional(),
    IpRanges: z
      .array(
        z.strictObject({ CidrIp: ipv4, Description: groupText('rule description').optional() }),
      )
      .optional(),
    Ipv6Ranges: z
      .array(
        z.strictObject({ CidrIpv6: ipv6, Description: groupText('rule description').optional() }),
      )
      .optional(),
    UserIdGroupPairs: z
      .array(z.strictObject({ GroupId, Description: groupText('rule description').optional() }))
      .optional(),
  })
  .superRefine((rule, context) => {
    const fail = (message: string) => context.addIssue({ code: 'custom', message });
    if (rule.IpProtocol === 'tcp' || rule.IpProtocol === 'udp') {
      const { FromPort = -1, ToPort = -1 } = rule;
      if (FromPort < 0 || ToPort < 0) fail('Enter a port or a range of ports.');
      else if (FromPort > ToPort) fail('A port range must start with the lower port.');
    }
    const sources = [rule.IpRanges, rule.Ipv6Ranges, rule.UserIdGroupPairs];
    if (!sources.some((source) => source?.length)) fail('Choose what the rule applies to.');
  });
const authorize = z.strictObject({ GroupId, IpPermissions: z.array(permission).min(1).max(60) });
const revoke = z.strictObject({
  GroupId,
  SecurityGroupRuleIds: z.array(id('sgr', 'a rule')).min(1).max(1000),
});

const RuleNumber = z
  .int('Enter a rule number.')
  .min(1, 'The rule number must be between 1 and 32766.')
  .max(32_766, 'The rule number must be between 1 and 32766.');
const aclEntry = z
  .strictObject({
    NetworkAclId,
    RuleNumber,
    Protocol: z.string().regex(/^(-1|\d{1,3})$/, 'Choose a protocol.'),
    RuleAction: z.enum(['allow', 'deny']),
    Egress: z.boolean(),
    CidrBlock: ipv4.optional(),
    Ipv6CidrBlock: ipv6.optional(),
    PortRange: z.strictObject({ From: port, To: port }).optional(),
    Icmp: z.strictObject({ Type: z.int(), Code: z.int() }).optional(),
  })
  .superRefine((entry, context) => {
    const fail = (message: string) => context.addIssue({ code: 'custom', message });
    if (!entry.CidrBlock === !entry.Ipv6CidrBlock) fail('Enter one CIDR block.');
    if (entry.Protocol === '6' || entry.Protocol === '17') {
      if (!entry.PortRange) fail('Enter a port or a range of ports.');
      else if (entry.PortRange.From > entry.PortRange.To) {
        fail('A port range must start with the lower port.');
      }
    }
    if ((entry.Protocol === '1' || entry.Protocol === '58') && !entry.Icmp) {
      fail('ICMP needs a type and a code.');
    }
  });

const flag = z.strictObject({ Value: z.boolean() });

export const ec2Inputs = {
  DescribeAvailabilityZones: z.strictObject({}),
  DescribeVpcs: list,
  DescribeVpcAttribute: z.strictObject({
    VpcId,
    Attribute: z.enum(['enableDnsSupport', 'enableDnsHostnames']),
  }),
  CreateVpc: z.strictObject({
    CidrBlock: networkCidr,
    InstanceTenancy: z.enum(['default', 'dedicated']).optional(),
    TagSpecifications: tagsFor('vpc'),
  }),
  /** AWS changes only one attribute in a request. */
  ModifyVpcAttribute: z
    .strictObject({
      VpcId,
      EnableDnsSupport: flag.optional(),
      EnableDnsHostnames: flag.optional(),
    })
    .refine(
      (input) => !input.EnableDnsSupport !== !input.EnableDnsHostnames,
      'Change one attribute at a time.',
    ),
  DeleteVpc: z.strictObject({ VpcId }),

  DescribeSubnets: list,
  CreateSubnet: z.strictObject({
    VpcId,
    CidrBlock: networkCidr,
    AvailabilityZone: z.string().min(1).max(64).optional(),
    TagSpecifications: tagsFor('subnet'),
  }),
  ModifySubnetAttribute: z.strictObject({ SubnetId, MapPublicIpOnLaunch: flag }),
  DeleteSubnet: z.strictObject({ SubnetId }),

  DescribeRouteTables: list,
  CreateRouteTable: z.strictObject({ VpcId, TagSpecifications: tagsFor('route-table') }),
  DeleteRouteTable: z.strictObject({ RouteTableId }),
  CreateRoute: z
    .strictObject({
      RouteTableId,
      DestinationCidrBlock: ipv4,
      GatewayId: InternetGatewayId.optional(),
      NatGatewayId: NatGatewayId.optional(),
    })
    .refine((route) => !route.GatewayId !== !route.NatGatewayId, 'Choose one target.'),
  DeleteRoute: z
    .strictObject({
      RouteTableId,
      DestinationCidrBlock: ipv4.optional(),
      DestinationIpv6CidrBlock: ipv6.optional(),
    })
    .refine(
      (route) => !route.DestinationCidrBlock !== !route.DestinationIpv6CidrBlock,
      'Choose one destination.',
    ),
  AssociateRouteTable: z.strictObject({ RouteTableId, SubnetId }),
  DisassociateRouteTable: z.strictObject({ AssociationId }),

  DescribeInternetGateways: list,
  CreateInternetGateway: z.strictObject({ TagSpecifications: tagsFor('internet-gateway') }),
  AttachInternetGateway: z.strictObject({ InternetGatewayId, VpcId }),
  DetachInternetGateway: z.strictObject({ InternetGatewayId, VpcId }),
  DeleteInternetGateway: z.strictObject({ InternetGatewayId }),

  /** The one EC2 operation that calls its filters "Filter". */
  DescribeNatGateways: z.strictObject({ Filter: filters, NextToken }),
  CreateNatGateway: z
    .strictObject({
      SubnetId,
      ConnectivityType: z.enum(['public', 'private']),
      AllocationId: AllocationId.optional(),
      TagSpecifications: tagsFor('natgateway'),
    })
    .refine((nat) => nat.ConnectivityType === 'private' || nat.AllocationId, {
      message: 'A public NAT gateway needs an Elastic IP address.',
    })
    .refine((nat) => nat.ConnectivityType === 'public' || !nat.AllocationId, {
      message: 'A private NAT gateway cannot have an Elastic IP address.',
    }),
  DeleteNatGateway: z.strictObject({ NatGatewayId }),

  DescribeAddresses: z.strictObject({ Filters: filters }),
  AllocateAddress: z.strictObject({
    Domain: z.literal('vpc'),
    TagSpecifications: tagsFor('elastic-ip'),
  }),
  ReleaseAddress: z.strictObject({ AllocationId }),

  DescribeSecurityGroups: list,
  DescribeSecurityGroupRules: list,
  CreateSecurityGroup: z.strictObject({
    VpcId,
    GroupName: groupText('security group name')
      .min(1, 'Enter a security group name.')
      .refine((name) => !/^sg-/i.test(name), 'The security group name cannot start with "sg-".'),
    Description: groupText('description').min(1, 'Enter a description.'),
    TagSpecifications: tagsFor('security-group'),
  }),
  DeleteSecurityGroup: z.strictObject({ GroupId }),
  AuthorizeSecurityGroupIngress: authorize,
  AuthorizeSecurityGroupEgress: authorize,
  RevokeSecurityGroupIngress: revoke,
  RevokeSecurityGroupEgress: revoke,

  DescribeNetworkAcls: list,
  CreateNetworkAcl: z.strictObject({ VpcId, TagSpecifications: tagsFor('network-acl') }),
  DeleteNetworkAcl: z.strictObject({ NetworkAclId }),
  CreateNetworkAclEntry: aclEntry,
  ReplaceNetworkAclEntry: aclEntry,
  DeleteNetworkAclEntry: z.strictObject({ NetworkAclId, RuleNumber, Egress: z.boolean() }),
  ReplaceNetworkAclAssociation: z.strictObject({ AssociationId, NetworkAclId }),

  DescribeNetworkInterfaces: list,

  CreateTags: z.strictObject({
    Resources: z.array(z.string().regex(/^[a-z]+-[0-9a-f]{8,17}$/)).length(1),
    Tags: ec2Tags.min(1),
  }),
  DeleteTags: z.strictObject({
    Resources: z.array(z.string().regex(/^[a-z]+-[0-9a-f]{8,17}$/)).length(1),
    Tags: z
      .array(z.strictObject({ Key: tag.shape.Key }))
      .min(1)
      .max(50),
  }),
};

export type Ec2Operation = keyof typeof ec2Inputs;
/** What the browser sends, before defaults are filled in. */
export type Ec2Input<Name extends Ec2Operation> = z.input<(typeof ec2Inputs)[Name]>;

export interface Vpc {
  VpcId: string;
  State: string;
  CidrBlock: string;
  IsDefault: boolean;
  InstanceTenancy?: string;
  DhcpOptionsId?: string;
  OwnerId?: string;
  CidrBlockAssociationSet?: { CidrBlock: string }[];
  Ipv6CidrBlockAssociationSet?: { Ipv6CidrBlock: string }[];
  Tags?: Tag[];
}
export interface Subnet {
  SubnetId: string;
  SubnetArn?: string;
  State: string;
  VpcId: string;
  CidrBlock: string;
  AvailabilityZone: string;
  AvailableIpAddressCount?: number;
  DefaultForAz?: boolean;
  MapPublicIpOnLaunch?: boolean;
  OwnerId?: string;
  Tags?: Tag[];
}
export interface Route {
  DestinationCidrBlock?: string;
  DestinationIpv6CidrBlock?: string;
  DestinationPrefixListId?: string;
  GatewayId?: string;
  NatGatewayId?: string;
  InstanceId?: string;
  NetworkInterfaceId?: string;
  TransitGatewayId?: string;
  VpcPeeringConnectionId?: string;
  State?: string;
  Origin?: string;
}
export interface RouteTable {
  RouteTableId: string;
  VpcId: string;
  OwnerId?: string;
  Routes?: Route[];
  Associations?: { RouteTableAssociationId: string; SubnetId?: string; Main?: boolean }[];
  Tags?: Tag[];
}
export interface InternetGateway {
  InternetGatewayId: string;
  OwnerId?: string;
  Attachments?: { VpcId: string; State: string }[];
  Tags?: Tag[];
}
export interface NatGateway {
  NatGatewayId: string;
  SubnetId: string;
  VpcId: string;
  State: 'pending' | 'failed' | 'available' | 'deleting' | 'deleted';
  FailureMessage?: string;
  ConnectivityType: 'public' | 'private';
  CreateTime?: string;
  NatGatewayAddresses?: { AllocationId?: string; PublicIp?: string; PrivateIp?: string }[];
  Tags?: Tag[];
}
export interface Address {
  AllocationId: string;
  PublicIp: string;
  AssociationId?: string;
  NetworkInterfaceId?: string;
  InstanceId?: string;
  PrivateIpAddress?: string;
  Tags?: Tag[];
}
export interface SecurityGroup {
  GroupId: string;
  GroupName: string;
  Description: string;
  VpcId: string;
  OwnerId?: string;
  Tags?: Tag[];
}
export interface SecurityGroupRule {
  SecurityGroupRuleId: string;
  GroupId: string;
  IsEgress: boolean;
  IpProtocol: string;
  FromPort?: number;
  ToPort?: number;
  CidrIpv4?: string;
  CidrIpv6?: string;
  PrefixListId?: string;
  ReferencedGroupInfo?: { GroupId: string };
  Description?: string;
}
export interface NetworkAclEntry {
  RuleNumber: number;
  Protocol: string;
  RuleAction: 'allow' | 'deny';
  Egress: boolean;
  CidrBlock?: string;
  Ipv6CidrBlock?: string;
  PortRange?: { From: number; To: number };
  Icmp?: { Type: number; Code: number };
}
export interface NetworkAcl {
  NetworkAclId: string;
  VpcId: string;
  IsDefault: boolean;
  OwnerId?: string;
  Entries?: NetworkAclEntry[];
  Associations?: { NetworkAclAssociationId: string; SubnetId: string }[];
  Tags?: Tag[];
}

interface Paged {
  NextToken?: string;
}
/** The parts of each answer the console uses. Dates are ISO strings, as they arrive over JSON. */
export interface Ec2Outputs {
  DescribeAvailabilityZones: Paged & { AvailabilityZones?: { ZoneName: string; State: string }[] };
  DescribeVpcs: Paged & { Vpcs?: Vpc[] };
  DescribeVpcAttribute: {
    EnableDnsSupport?: { Value: boolean };
    EnableDnsHostnames?: { Value: boolean };
  };
  CreateVpc: { Vpc: Vpc };
  DescribeSubnets: Paged & { Subnets?: Subnet[] };
  CreateSubnet: { Subnet: Subnet };
  DescribeRouteTables: Paged & { RouteTables?: RouteTable[] };
  CreateRouteTable: { RouteTable: RouteTable };
  AssociateRouteTable: { AssociationId: string };
  DescribeInternetGateways: Paged & { InternetGateways?: InternetGateway[] };
  CreateInternetGateway: { InternetGateway: InternetGateway };
  DescribeNatGateways: Paged & { NatGateways?: NatGateway[] };
  CreateNatGateway: { NatGateway: NatGateway };
  DescribeAddresses: Paged & { Addresses?: Address[] };
  AllocateAddress: { AllocationId: string; PublicIp: string };
  DescribeSecurityGroups: Paged & { SecurityGroups?: SecurityGroup[] };
  DescribeSecurityGroupRules: Paged & { SecurityGroupRules?: SecurityGroupRule[] };
  CreateSecurityGroup: { GroupId: string };
  DescribeNetworkAcls: Paged & { NetworkAcls?: NetworkAcl[] };
  CreateNetworkAcl: { NetworkAcl: NetworkAcl };
  ReplaceNetworkAclAssociation: { NewAssociationId: string };
  DescribeNetworkInterfaces: Paged & {
    NetworkInterfaces?: {
      NetworkInterfaceId: string;
      InterfaceType?: string;
      Description?: string;
      Status?: string;
    }[];
  };
}
