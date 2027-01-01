import type { Ec2Input, Ec2Operation, Ec2Outputs, Ec2ResourceType } from '@awsome/shared';
import type { Kind } from './ec2.ts';

export interface Layout {
  /** Goes before every name. Empty for no Name tags. */
  prefix: string;
  cidr: string;
  tenancy: 'default' | 'dedicated';
  zones: string[];
  publicSubnets: number;
  privateSubnets: number;
  nat: 'none' | 'one' | 'each';
  dnsSupport: boolean;
  dnsHostnames: boolean;
  /** The user's own subnet ranges, by subnet key. */
  ranges: Record<string, string>;
}
export interface PlannedSubnet {
  key: string;
  label: string;
  zone: string;
  cidr: string;
  public: boolean;
}
export interface PlanStep {
  text: string;
  operation: Ec2Operation;
  /** "$vpc" stands for the ID that the step with the key "vpc" got. */
  input: object;
  /** What the step creates. */
  creates?: { key: string; kind: Kind };
  /** Repeats a reading operation until the NAT gateway can be used. */
  wait?: boolean;
}

const size = (bits: number) => 2 ** (32 - bits);
function parse(cidr: string) {
  const [address = '', bits = ''] = cidr.split('/');
  const start = address.split('.').reduce((sum, part) => sum * 256 + Number(part), 0);
  const length = size(Number(bits));
  return { start: start - (start % length), bits: Number(bits), length };
}
const show = (start: number, bits: number) =>
  `${[24, 16, 8, 0].map((shift) => Math.floor(start / 2 ** shift) % 256).join('.')}/${bits}`;

/** Public subnets start at the beginning of the VPC, private ones halfway if they fit there. */
export function planSubnets(layout: Layout): PlannedSubnet[] {
  const { cidr, zones, publicSubnets, privateSubnets } = layout;
  const vpc = /^[\d.]+\/\d+$/.test(cidr) ? parse(cidr) : undefined;
  const bits = vpc && Math.min(28, vpc.bits + 4);
  const room = vpc ? vpc.length / size(bits!) : 0;
  const half = Math.max(publicSubnets, Math.min(room / 2, room - privateSubnets));
  const make = (isPublic: boolean, index: number): PlannedSubnet => {
    const kind = isPublic ? 'public' : 'private';
    const key = `${kind}${index + 1}`;
    const block = isPublic ? index : half + index;
    return {
      key,
      label: `${isPublic ? 'Public' : 'Private'} subnet ${index + 1}`,
      zone: zones[index % zones.length] ?? '',
      cidr:
        layout.ranges[key] ??
        (vpc && block < room ? show(vpc.start + block * size(bits!), bits!) : ''),
      public: isPublic,
    };
  };
  return [
    ...Array.from({ length: publicSubnets }, (_, index) => make(true, index)),
    ...Array.from({ length: privateSubnets }, (_, index) => make(false, index)),
  ];
}

/** Checked before anything is created. Otherwise a mistake would leave half a network. */
export function subnetProblems(layout: Layout, valid: (cidr: string) => string | undefined) {
  const problems: Record<string, string> = {};
  const vpc = parse(layout.cidr);
  const seen: { label: string; start: number; end: number }[] = [];
  for (const { key, label, cidr } of planSubnets(layout)) {
    const wrong = cidr ? valid(cidr) : 'The VPC is too small for this subnet.';
    if (wrong) {
      problems[key] = wrong;
      continue;
    }
    const { start, length } = parse(cidr);
    const end = start + length;
    const other = seen.find((range) => start < range.end && range.start < end);
    if (start < vpc.start || end > vpc.start + vpc.length) {
      problems[key] = `The range must lie within ${layout.cidr}.`;
    } else if (other) problems[key] = `The range overlaps ${other.label.toLowerCase()}.`;
    seen.push({ label, start, end });
  }
  return problems;
}

/** NAT gateways sit in public subnets, one for all zones or one for each. */
export const natZones = ({ nat, zones }: Layout) =>
  nat === 'none' ? [] : nat === 'one' ? zones.slice(0, 1) : zones;

/** Everything to create, in an order in which each step has what it needs. */
export function planVpc(layout: Layout): PlanStep[] {
  const { prefix, zones } = layout;
  const subnets = planSubnets(layout);
  const steps: PlanStep[] = [];
  const add = <Name extends Ec2Operation>(
    text: string,
    operation: Name,
    input: Ec2Input<Name>,
    more: Partial<PlanStep> = {},
  ) => steps.push({ text, operation, input, ...more });
  const tags = <Type extends Ec2ResourceType>(type: Type, name: string) =>
    prefix
      ? {
          TagSpecifications: [
            { ResourceType: type, Tags: [{ Key: 'Name', Value: `${prefix}-${name}` }] },
          ],
        }
      : {};
  const everywhere = '0.0.0.0/0';

  add(
    'Create VPC',
    'CreateVpc',
    { CidrBlock: layout.cidr, InstanceTenancy: layout.tenancy, ...tags('vpc', 'vpc') },
    { creates: { key: 'vpc', kind: 'vpc' } },
  );
  const dns = (on: boolean) => `${on ? 'Enable' : 'Disable'} DNS`;
  add(`${dns(layout.dnsSupport)} resolution`, 'ModifyVpcAttribute', {
    VpcId: '$vpc',
    EnableDnsSupport: { Value: layout.dnsSupport },
  });
  add(`${dns(layout.dnsHostnames)} hostnames`, 'ModifyVpcAttribute', {
    VpcId: '$vpc',
    EnableDnsHostnames: { Value: layout.dnsHostnames },
  });
  for (const { key, label, zone, cidr } of subnets) {
    add(
      `Create ${label.toLowerCase()}`,
      'CreateSubnet',
      {
        VpcId: '$vpc',
        CidrBlock: cidr,
        AvailabilityZone: zone,
        ...tags('subnet', `subnet-${key}-${zone}`),
      },
      { creates: { key, kind: 'subnet' } },
    );
  }

  const open = subnets.filter((subnet) => subnet.public);
  if (open.length) {
    add('Create internet gateway', 'CreateInternetGateway', tags('internet-gateway', 'igw'), {
      creates: { key: 'igw', kind: 'internetGateway' },
    });
    add('Attach internet gateway to the VPC', 'AttachInternetGateway', {
      InternetGatewayId: '$igw',
      VpcId: '$vpc',
    });
    add(
      'Create public route table',
      'CreateRouteTable',
      { VpcId: '$vpc', ...tags('route-table', 'rtb-public') },
      { creates: { key: 'rtb-public', kind: 'routeTable' } },
    );
    add('Add route to the internet gateway', 'CreateRoute', {
      RouteTableId: '$rtb-public',
      DestinationCidrBlock: everywhere,
      GatewayId: '$igw',
    });
    for (const { key, label } of open) {
      add(`Associate ${label.toLowerCase()} with its route table`, 'AssociateRouteTable', {
        RouteTableId: '$rtb-public',
        SubnetId: `$${key}`,
      });
    }
  }

  const gateways = natZones(layout);
  gateways.forEach((zone, index) => {
    add(
      `Allocate Elastic IP address for ${zone}`,
      'AllocateAddress',
      { Domain: 'vpc', ...tags('elastic-ip', `eip-${zone}`) },
      { creates: { key: `eip${index}`, kind: 'address' } },
    );
    add(
      `Create NAT gateway in ${zone}`,
      'CreateNatGateway',
      {
        SubnetId: `$public${index + 1}`,
        ConnectivityType: 'public',
        AllocationId: `$eip${index}`,
        ...tags('natgateway', `nat-${zone}`),
      },
      { creates: { key: `nat${index}`, kind: 'natGateway' } },
    );
  });
  gateways.forEach((zone, index) =>
    add(
      `Wait for the NAT gateway in ${zone}`,
      'DescribeNatGateways',
      { Filter: [{ Name: 'nat-gateway-id', Values: [`$nat${index}`] }] },
      { wait: true },
    ),
  );

  // Each private subnet has its own table, so that each can use the NAT gateway of its own zone.
  for (const { key, label, zone } of subnets.filter((subnet) => !subnet.public)) {
    const table = `rtb-${key}`;
    add(
      `Create route table for ${label.toLowerCase()}`,
      'CreateRouteTable',
      { VpcId: '$vpc', ...tags('route-table', `${table}-${zone}`) },
      { creates: { key: table, kind: 'routeTable' } },
    );
    if (gateways.length) {
      add(`Add route from ${label.toLowerCase()} to the NAT gateway`, 'CreateRoute', {
        RouteTableId: `$${table}`,
        DestinationCidrBlock: everywhere,
        NatGatewayId: `$nat${Math.max(0, layout.nat === 'each' ? zones.indexOf(zone) : 0)}`,
      });
    }
    add(`Associate ${label.toLowerCase()} with its route table`, 'AssociateRouteTable', {
      RouteTableId: `$${table}`,
      SubnetId: `$${key}`,
    });
  }
  return steps;
}

/** Puts the real IDs in place of "$vpc" and the like. */
export const fillIds = (input: object, ids: Record<string, string>) =>
  JSON.parse(
    JSON.stringify(input, (_, value: unknown) =>
      typeof value === 'string' && value.startsWith('$') ? (ids[value.slice(1)] ?? value) : value,
    ),
  ) as object;

/** Where the answer of each creating operation has the new ID. */
const newIds: { [Name in keyof Ec2Outputs]?: (result: Ec2Outputs[Name]) => string } = {
  CreateVpc: ({ Vpc }) => Vpc.VpcId,
  CreateSubnet: ({ Subnet }) => Subnet.SubnetId,
  CreateInternetGateway: ({ InternetGateway }) => InternetGateway.InternetGatewayId,
  CreateRouteTable: ({ RouteTable }) => RouteTable.RouteTableId,
  AllocateAddress: ({ AllocationId }) => AllocationId,
  CreateSecurityGroup: ({ GroupId }) => GroupId,
  RunInstances: ({ Instances }) => Instances[0]!.InstanceId,
  CreateNatGateway: ({ NatGateway }) => NatGateway.NatGatewayId,
};
export const newId = (operation: Ec2Operation, result: unknown) =>
  (newIds[operation as 'CreateVpc'] as (result: unknown) => string)(result);
