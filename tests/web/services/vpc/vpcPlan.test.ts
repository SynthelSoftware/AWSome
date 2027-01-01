import { ec2Inputs } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  fillIds,
  planSubnets,
  planVpc,
  subnetProblems,
  type Layout,
} from '../../../../apps/web/src/services/vpc/vpcPlan.ts';

const layout: Layout = {
  prefix: 'shop',
  cidr: '10.0.0.0/16',
  tenancy: 'default',
  zones: ['us-east-1a', 'us-east-1b'],
  publicSubnets: 2,
  privateSubnets: 2,
  nat: 'each',
  dnsSupport: true,
  dnsHostnames: true,
  ranges: {},
};
const ranges = (change: Partial<Layout>) =>
  planSubnets({ ...layout, ...change }).map(({ cidr }) => cidr);
const valid = (cidr: string) =>
  ec2Inputs.CreateVpc.shape.CidrBlock.safeParse(cidr).error?.issues[0]?.message;

test('divides a VPC into subnets that do not overlap', () => {
  expect(ranges({})).toEqual(['10.0.0.0/20', '10.0.16.0/20', '10.0.128.0/20', '10.0.144.0/20']);
  expect(ranges({ cidr: '192.168.7.0/24', publicSubnets: 0 })).toEqual([
    '192.168.7.128/28',
    '192.168.7.144/28',
  ]);
  for (let bits = 16; bits <= 28; bits++) {
    for (const privateSubnets of [0, 2, 4]) {
      const some = { ...layout, cidr: `10.0.0.0/${bits}`, privateSubnets };
      const fits = 2 ** (Math.min(28, bits + 4) - bits) >= 2 + privateSubnets;
      expect(Object.keys(subnetProblems(some, valid)).length === 0).toBe(fits);
    }
  }
});

test('explains ranges that cannot work', () => {
  const own = { public2: '10.0.8.0/24', private1: '10.1.0.0/24', private2: 'x' };
  const problems = subnetProblems({ ...layout, ranges: own }, valid);
  expect(problems.public2).toBe('The range overlaps public subnet 1.');
  expect(problems.private1).toBe('The range must lie within 10.0.0.0/16.');
  expect(problems.private2).toMatch(/Enter an IPv4 CIDR block/);
});

test.each(['none', 'one', 'each'] as const)('plans valid steps with NAT gateways: %s', (nat) => {
  const prefixes = {
    vpc: 'vpc',
    subnet: 'subnet',
    routeTable: 'rtb',
    internetGateway: 'igw',
    natGateway: 'nat',
    address: 'eipalloc',
  };
  const ids: Record<string, string> = {};
  const plan = planVpc({ ...layout, nat });
  plan.forEach(({ operation, input, creates }, index) => {
    // An ID that no earlier step created would be missing here, and fail the check.
    expect(ec2Inputs[operation].safeParse(fillIds(input, ids)).error?.issues).toBeUndefined();
    if (!creates) return;
    const prefix = prefixes[creates.kind as 'vpc'];
    ids[creates.key] = `${prefix}-${index.toString(16).padStart(17, '0')}`;
  });
  const routes = plan.filter(({ operation }) => operation === 'CreateRoute');
  const targets = routes.map(({ input }) => ('NatGatewayId' in input ? input.NatGatewayId : 'igw'));
  expect(targets).toEqual(
    { none: ['igw'], one: ['igw', '$nat0', '$nat0'], each: ['igw', '$nat0', '$nat1'] }[nat],
  );
  expect(new Set(plan.map(({ text }) => text)).size).toBe(plan.length);
});
