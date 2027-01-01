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
const InstanceId = id('i', 'an instance');
const VolumeId = id('vol', 'a volume');
const SnapshotId = id('snap', 'a snapshot');
const KeyPairId = id('key', 'a key pair');
/** For the services whose requests also name EC2 resources. */
export const ec2Ids = { VpcId, SubnetId, GroupId, InstanceId };
/** The emulator's own images have readable IDs, such as ami-alpine. */
const ImageId = z.string().regex(/^ami-[a-z0-9-]{1,64}$/, 'Choose an AMI.');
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
  | 'network-acl'
  | 'instance'
  | 'volume'
  | 'snapshot'
  | 'image'
  | 'key-pair';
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
const InstanceIds = z.array(InstanceId).min(1, 'Choose an instance.').max(100);
/** Floci accepts types that do not exist, so the console offers only those it lists. */
const LaunchTemplateId = id('lt', 'a launch template');
const InstanceType = z.string().regex(/^[a-z0-9-]+\.[a-z0-9-]+$/, 'Choose an instance type.');
const KeyName = z
  .string()
  .min(1, 'Enter a name for the key pair.')
  .max(255, 'The key pair name must be at most 255 characters.')
  .regex(/^[\x20-\x7e]+$/, 'The key pair name can contain only ASCII characters.')
  .refine((name) => name === name.trim(), 'The name must not begin or end with a space.');
const DeviceName = z
  .string()
  .regex(
    /^(\/dev\/(sd[a-z]\d{0,2}|xvd[a-z]{1,2})|xvd[a-z]{1,2})$/,
    'Enter a device name, such as /dev/sdf.',
  );

export interface VolumeType {
  value: string;
  label: string;
  /** In GiB. */
  size: [min: number, max: number];
  /** Only for types whose IOPS can be chosen. */
  iops?: [min: number, max: number];
  /** In MiB/s. */
  throughput?: [min: number, max: number];
}
/** Limits from the CreateVolume page of the EC2 API Reference. */
export const volumeTypes: [VolumeType, ...VolumeType[]] = [
  {
    value: 'gp3',
    label: 'General Purpose SSD (gp3)',
    size: [1, 65_536],
    iops: [3000, 80_000],
    throughput: [125, 2000],
  },
  { value: 'gp2', label: 'General Purpose SSD (gp2)', size: [1, 16_384] },
  { value: 'io1', label: 'Provisioned IOPS SSD (io1)', size: [4, 16_384], iops: [100, 64_000] },
  { value: 'io2', label: 'Provisioned IOPS SSD (io2)', size: [4, 65_536], iops: [100, 256_000] },
  { value: 'st1', label: 'Throughput Optimized HDD (st1)', size: [125, 16_384] },
  { value: 'sc1', label: 'Cold HDD (sc1)', size: [125, 16_384] },
  { value: 'standard', label: 'Magnetic (standard)', size: [1, 1024] },
];
const volumeFields = {
  VolumeType: z.enum(['gp3', 'gp2', 'io1', 'io2', 'st1', 'sc1', 'standard']),
  Iops: z.int().optional(),
  Throughput: z.int().optional(),
};
function checkVolume(
  volume: {
    VolumeType: string;
    Size?: number | undefined;
    Iops?: number | undefined;
    Throughput?: number | undefined;
  },
  context: z.RefinementCtx,
) {
  const type = volumeTypes.find(({ value }) => value === volume.VolumeType)!;
  const check = (
    path: string,
    what: string,
    value: number | undefined,
    limits: [number, number] | undefined,
  ) => {
    if (value === undefined) return;
    const message = !limits
      ? `The ${what} cannot be chosen for ${type.value}.`
      : value < limits[0] || value > limits[1]
        ? `The ${what} must be between ${limits[0]} and ${limits[1]} for ${type.value}.`
        : undefined;
    if (message) context.addIssue({ code: 'custom', path: [path], message });
  };
  check('Size', 'size', volume.Size, type.size);
  check('Iops', 'IOPS', volume.Iops, type.iops);
  check('Throughput', 'throughput', volume.Throughput, type.throughput);
  if (/^io/.test(type.value) && volume.Iops === undefined) {
    context.addIssue({ code: 'custom', path: ['Iops'], message: 'Enter the IOPS.' });
  }
}
const Size = z.int('Enter the size in GiB.');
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

/** What a launch template holds. Everything is optional, but without an image nothing launches. */
const LaunchTemplateData = z.strictObject({
  ImageId,
  InstanceType,
  KeyName: z.string().min(1).max(255).optional(),
  SecurityGroupIds: z.array(GroupId).max(5, 'At most 5 security groups.').optional(),
  UserData: z.base64().max(21_848, 'The user data must be at most 16 KB.').optional(),
});
const VersionDescription = z
  .string()
  .max(255, 'The description must be at most 255 characters.')
  .optional();

export const ec2Inputs = {
  DescribeLaunchTemplates: z.strictObject({
    LaunchTemplateIds: z.array(LaunchTemplateId).optional(),
    NextToken: z.string().min(1).optional(),
  }),
  DescribeLaunchTemplateVersions: z.strictObject({
    LaunchTemplateId,
    NextToken: z.string().min(1).optional(),
  }),
  CreateLaunchTemplate: z.strictObject({
    LaunchTemplateName: z
      .string()
      .regex(
        /^[a-zA-Z0-9().\-/_]{3,128}$/,
        'The name needs 3 to 128 letters, numbers and these characters: ( ) . - / _',
      ),
    VersionDescription,
    LaunchTemplateData,
  }),
  CreateLaunchTemplateVersion: z.strictObject({
    LaunchTemplateId,
    VersionDescription,
    LaunchTemplateData,
  }),
  ModifyLaunchTemplate: z.strictObject({
    LaunchTemplateId,
    DefaultVersion: z.string().regex(/^[1-9]\d*$/, 'Choose a version.'),
  }),
  DeleteLaunchTemplate: z.strictObject({ LaunchTemplateId }),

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

  DescribeInstances: list,
  DescribeInstanceTypes: list,
  DescribeInstanceStatus: z.strictObject({ InstanceIds, NextToken }),
  DescribeInstanceAttribute: z.strictObject({ InstanceId, Attribute: z.literal('userData') }),
  RunInstances: z
    .strictObject({
      ImageId,
      InstanceType,
      MinCount: z.int().min(1),
      MaxCount: z
        .int('Enter the number of instances.')
        .min(1, 'Launch at least one instance.')
        .max(20, 'Launch at most 20 instances at once.'),
      KeyName: KeyName.optional(),
      NetworkInterfaces: z
        .array(
          z.strictObject({
            DeviceIndex: z.literal(0),
            SubnetId,
            AssociatePublicIpAddress: z.boolean(),
            Groups: z.array(GroupId).min(1, 'Choose a security group.').max(16),
          }),
        )
        .length(1),
      BlockDeviceMappings: z
        .array(
          z.strictObject({
            DeviceName,
            Ebs: z
              .strictObject({
                VolumeSize: Size,
                ...volumeFields,
                DeleteOnTermination: z.boolean(),
              })
              .superRefine((ebs, context) =>
                checkVolume({ ...ebs, Size: ebs.VolumeSize }, context),
              ),
          }),
        )
        .max(20)
        .refine(
          (all) => new Set(all.map((one) => one.DeviceName)).size === all.length,
          'Use each device name once.',
        )
        .optional(),
      IamInstanceProfile: z.strictObject({ Name: z.string().min(1).max(128) }).optional(),
      InstanceInitiatedShutdownBehavior: z.enum(['stop', 'terminate']).optional(),
      /** Base64. AWS limits the text to 16 KB before encoding. */
      UserData: z.base64().max(21_848, 'User data must be at most 16 KB.').optional(),
      TagSpecifications: tagsFor('instance'),
    })
    .refine((input) => input.MinCount <= input.MaxCount),
  StartInstances: z.strictObject({ InstanceIds }),
  StopInstances: z.strictObject({ InstanceIds }),
  RebootInstances: z.strictObject({ InstanceIds }),
  TerminateInstances: z.strictObject({ InstanceIds }),
  ModifyInstanceAttribute: z
    .strictObject({
      InstanceId,
      InstanceType: z.strictObject({ Value: InstanceType }).optional(),
      Groups: z.array(GroupId).min(1, 'Choose a security group.').max(16).optional(),
    })
    .refine((input) => !input.InstanceType !== !input.Groups, 'Change one attribute at a time.'),

  /** All images of the emulator are public, so the owner tells its own from the user's. */
  DescribeImages: z.strictObject({
    Filters: filters,
    Owners: z.array(z.enum(['self', 'amazon'])).optional(),
    NextToken,
  }),
  CreateImage: z.strictObject({
    InstanceId,
    Name: z
      .string()
      .min(3, 'The image name must be at least 3 characters.')
      .max(128, 'The image name must be at most 128 characters.')
      .regex(
        /^[\w()[\] ./'@-]+$/,
        "The image name can contain only letters, numbers, spaces and ()[]./-'@_",
      ),
    Description: z.string().min(1).max(255).optional(),
    NoReboot: z.boolean(),
  }),
  DeregisterImage: z.strictObject({ ImageId }),

  DescribeKeyPairs: z.strictObject({ Filters: filters }),
  CreateKeyPair: z.strictObject({
    KeyName,
    KeyType: z.enum(['rsa', 'ed25519']),
    KeyFormat: z.enum(['pem', 'ppk']),
    TagSpecifications: tagsFor('key-pair'),
  }),
  ImportKeyPair: z.strictObject({
    KeyName,
    /** The SDK takes bytes. */
    PublicKeyMaterial: z
      .string()
      .trim()
      .regex(
        /^ssh-(rsa|ed25519) [\w+/=]{1,4096}( .*)?$/,
        'Enter a public key that begins with ssh-rsa or ssh-ed25519.',
      )
      .transform((text) => new TextEncoder().encode(text)),
    TagSpecifications: tagsFor('key-pair'),
  }),
  DeleteKeyPair: z.strictObject({ KeyPairId }),

  DescribeVolumes: list,
  CreateVolume: z
    .strictObject({
      AvailabilityZone: z.string().min(1, 'Choose an Availability Zone.').max(64),
      Size: Size.optional(),
      SnapshotId: SnapshotId.optional(),
      ...volumeFields,
      TagSpecifications: tagsFor('volume'),
    })
    .superRefine((volume, context) => {
      if (volume.Size === undefined && !volume.SnapshotId) {
        context.addIssue({ code: 'custom', path: ['Size'], message: 'Enter the size in GiB.' });
      }
      checkVolume(volume, context);
    }),
  ModifyVolume: z
    .strictObject({ VolumeId, Size: Size.optional(), ...volumeFields })
    .superRefine(checkVolume),
  AttachVolume: z.strictObject({ VolumeId, InstanceId, Device: DeviceName }),
  DetachVolume: z.strictObject({ VolumeId }),
  DeleteVolume: z.strictObject({ VolumeId }),
  DescribeSnapshots: z.strictObject({
    Filters: filters,
    OwnerIds: z.tuple([z.literal('self')]),
    NextToken,
  }),
  CreateSnapshot: z.strictObject({
    VolumeId,
    Description: z.string().min(1).max(255).optional(),
    TagSpecifications: tagsFor('snapshot'),
  }),
  DeleteSnapshot: z.strictObject({ SnapshotId }),
  AssociateAddress: z.strictObject({ AllocationId, InstanceId }),
  DisassociateAddress: z.strictObject({
    AssociationId: z.string().regex(/^eipassoc-[0-9a-f]{8,17}$/, 'Unknown association.'),
  }),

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

export type InstanceState =
  'pending' | 'running' | 'shutting-down' | 'terminated' | 'stopping' | 'stopped';
export interface Instance {
  InstanceId: string;
  ImageId: string;
  State: { Name: InstanceState };
  InstanceType: string;
  KeyName?: string;
  LaunchTime?: string;
  Placement?: { AvailabilityZone?: string; Tenancy?: string };
  Monitoring?: { State: string };
  SubnetId?: string;
  VpcId?: string;
  PrivateIpAddress?: string;
  PublicIpAddress?: string;
  PrivateDnsName?: string;
  PublicDnsName?: string;
  SecurityGroups?: { GroupId: string; GroupName: string }[];
  Architecture?: string;
  PlatformDetails?: string;
  RootDeviceName?: string;
  IamInstanceProfile?: { Arn: string };
  MetadataOptions?: { HttpTokens?: string };
  StateTransitionReason?: string;
  /** Added from the reservation, which holds it in the answer. */
  OwnerId?: string;
  Tags?: Tag[];
}
export interface InstanceTypeInfo {
  InstanceType: string;
  VCpuInfo?: { DefaultVCpus: number };
  MemoryInfo?: { SizeInMiB: number };
  ProcessorInfo?: { SupportedArchitectures?: string[] };
  FreeTierEligible?: boolean;
}
export interface Image {
  ImageId: string;
  Name?: string;
  Description?: string;
  State: string;
  OwnerId?: string;
  ImageOwnerAlias?: string;
  Public?: boolean;
  Architecture?: string;
  PlatformDetails?: string;
  CreationDate?: string;
  RootDeviceName?: string;
  RootDeviceType?: string;
  VirtualizationType?: string;
  BlockDeviceMappings?: {
    DeviceName: string;
    Ebs?: { VolumeSize?: number; VolumeType?: string };
  }[];
  Tags?: Tag[];
}
export interface KeyPair {
  KeyPairId: string;
  KeyName: string;
  KeyType?: string;
  KeyFingerprint?: string;
  CreateTime?: string;
  Tags?: Tag[];
}
export interface Volume {
  VolumeId: string;
  Size: number;
  VolumeType: string;
  State: string;
  AvailabilityZone: string;
  Encrypted?: boolean;
  Iops?: number;
  Throughput?: number;
  SnapshotId?: string;
  CreateTime?: string;
  Attachments?: {
    InstanceId: string;
    Device: string;
    State: string;
    DeleteOnTermination?: boolean;
  }[];
  Tags?: Tag[];
}
export interface Snapshot {
  SnapshotId: string;
  VolumeId: string;
  VolumeSize: number;
  State: string;
  Progress?: string;
  Description?: string;
  StartTime?: string;
  OwnerId?: string;
  Encrypted?: boolean;
  Tags?: Tag[];
}

export interface LaunchTemplate {
  LaunchTemplateId: string;
  LaunchTemplateName: string;
  CreateTime?: string;
  DefaultVersionNumber: number;
  LatestVersionNumber: number;
}
export interface LaunchTemplateVersion {
  VersionNumber: number;
  VersionDescription?: string;
  DefaultVersion: boolean;
  CreateTime?: string;
  LaunchTemplateData: {
    ImageId?: string;
    InstanceType?: string;
    KeyName?: string;
    SecurityGroupIds?: string[];
    UserData?: string;
  };
}

interface Paged {
  NextToken?: string;
}
/** The parts of each answer the console uses. Dates are ISO strings, as they arrive over JSON. */
export interface Ec2Outputs {
  DescribeLaunchTemplates: Paged & { LaunchTemplates?: LaunchTemplate[] };
  DescribeLaunchTemplateVersions: Paged & { LaunchTemplateVersions?: LaunchTemplateVersion[] };
  CreateLaunchTemplate: { LaunchTemplate: LaunchTemplate };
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
  DescribeInstances: Paged & { Reservations?: { OwnerId?: string; Instances?: Instance[] }[] };
  DescribeInstanceTypes: Paged & { InstanceTypes?: InstanceTypeInfo[] };
  DescribeInstanceStatus: Paged & {
    InstanceStatuses?: {
      InstanceId: string;
      SystemStatus?: { Status: string };
      InstanceStatus?: { Status: string };
    }[];
  };
  DescribeInstanceAttribute: { UserData?: { Value?: string } };
  RunInstances: { Instances: Instance[] };
  DescribeImages: Paged & { Images?: Image[] };
  CreateImage: { ImageId: string };
  DescribeKeyPairs: { KeyPairs?: KeyPair[] };
  CreateKeyPair: KeyPair & { KeyMaterial: string };
  ImportKeyPair: KeyPair;
  DescribeVolumes: Paged & { Volumes?: Volume[] };
  CreateVolume: Volume;
  DescribeSnapshots: Paged & { Snapshots?: Snapshot[] };
  CreateSnapshot: Snapshot;
  AssociateAddress: { AssociationId: string };
  DescribeNetworkInterfaces: Paged & {
    NetworkInterfaces?: {
      NetworkInterfaceId: string;
      InterfaceType?: string;
      Description?: string;
      Status?: string;
    }[];
  };
}
