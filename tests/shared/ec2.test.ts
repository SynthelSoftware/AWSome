import { expect, test } from 'vitest';
import { cliCommand } from '../../packages/shared/src/cli.ts';
import { ec2Inputs, type Ec2Operation } from '../../packages/shared/src/ec2.ts';

const problem = (name: Ec2Operation, input: object) =>
  ec2Inputs[name].safeParse(input).error?.issues[0]?.message;
const VpcId = 'vpc-0123abcd';
const GroupId = 'sg-0123abcd';
const NetworkAclId = 'acl-0123abcd';

test.each([
  ['10.0.0.0/16', undefined],
  ['10.0.0.0/28', undefined],
  ['10.0.0.0/15', 'between /16 and /28'],
  ['10.0.0.0/29', 'between /16 and /28'],
  ['10.0.0/16', 'IPv4 CIDR'],
  ['10.0.0.256/16', 'IPv4 CIDR'],
  ['nope', 'IPv4 CIDR'],
])('checks the VPC range %s', (CidrBlock, expected) => {
  const found = problem('CreateVpc', { CidrBlock });
  if (expected) expect(found).toContain(expected);
  else expect(found).toBeUndefined();
});

const rule = (more: object) => ({
  GroupId,
  IpPermissions: [
    { IpProtocol: 'tcp', FromPort: 80, ToPort: 80, IpRanges: [{ CidrIp: '0.0.0.0/0' }], ...more },
  ],
});
test('checks security group rules', () => {
  const check = (more: object) => problem('AuthorizeSecurityGroupIngress', rule(more));
  expect(check({})).toBeUndefined();
  expect(check({ IpProtocol: '-1', FromPort: undefined, ToPort: undefined })).toBeUndefined();
  expect(check({ FromPort: 90 })).toContain('lower port');
  expect(check({ FromPort: undefined })).toContain('Enter a port');
  expect(check({ ToPort: 70_000 })).toContain('at most 65535');
  expect(check({ IpRanges: undefined })).toContain('applies to');
  expect(check({ IpRanges: [{ CidrIp: '::/0' }] })).toContain('IPv4');
  expect(check({ IpRanges: [], Ipv6Ranges: [{ CidrIpv6: '::/0' }] })).toBeUndefined();
});

test('checks security group names', () => {
  const check = (GroupName: string) =>
    problem('CreateSecurityGroup', { VpcId, GroupName, Description: 'x' });
  expect(check('web servers (v1)')).toBeUndefined();
  expect(check('sg-web')).toContain('cannot start');
  expect(check('wéb')).toContain('can contain only');
});

test('checks network ACL rules', () => {
  const entry = {
    NetworkAclId,
    RuleNumber: 100,
    Protocol: '6',
    RuleAction: 'allow',
    Egress: false,
    CidrBlock: '0.0.0.0/0',
    PortRange: { From: 80, To: 80 },
  };
  const check = (more: object) => problem('CreateNetworkAclEntry', { ...entry, ...more });
  expect(check({})).toBeUndefined();
  expect(check({ PortRange: undefined })).toContain('Enter a port');
  expect(check({ RuleNumber: 32_767 })).toContain('between 1 and 32766');
  expect(check({ Ipv6CidrBlock: '::/0' })).toContain('one CIDR');
  expect(check({ Protocol: '1', PortRange: undefined })).toContain('ICMP');
});

test('uses the AWS CLI names that differ from the API', () => {
  const cli = (operation: string, input: object) =>
    cliCommand({ service: 'ec2', operation, input, region: 'r', endpoint: 'e' }, 'bash');
  expect(cli('DeleteNetworkAclEntry', { Egress: false })).toContain('--ingress');
  expect(cli('DeleteNetworkAclEntry', { Egress: true })).toContain('--egress');
  expect(cli('CreateNetworkAclEntry', { Icmp: { Type: -1, Code: -1 } })).toContain(
    `--icmp-type-code '{"Type":-1,"Code":-1}'`,
  );
  expect(cli('ModifySubnetAttribute', { MapPublicIpOnLaunch: { Value: false } })).toContain(
    '--no-map-public-ip-on-launch',
  );
});
