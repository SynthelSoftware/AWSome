import type { SecurityGroupRule } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  routeCommands,
  ruleCommands,
  toRouteRow,
  toRow,
} from '../../../../apps/web/src/services/vpc/rows.ts';

const rule = (id: string, more: Partial<SecurityGroupRule>): SecurityGroupRule => ({
  SecurityGroupRuleId: id,
  GroupId: 'sg-1',
  IsEgress: false,
  IpProtocol: 'tcp',
  FromPort: 80,
  ToPort: 80,
  CidrIpv4: '0.0.0.0/0',
  ...more,
});
const names = (commands: { operation: string }[]) => commands.map(({ operation }) => operation);

test('leaves rules alone that were not edited, even unusual ones', () => {
  const saved = [
    rule('a', {}),
    rule('b', { IpProtocol: '-1', FromPort: -1, ToPort: -1 }),
    rule('c', { IpProtocol: 'icmp', FromPort: 8, ToPort: 0 }),
    rule('d', { IpProtocol: '50' }),
    { ...rule('e', { PrefixListId: 'pl-1' }), CidrIpv4: undefined } as never,
  ];
  expect(ruleCommands('sg-1', false, saved, saved.map(toRow))).toEqual([]);
  expect(saved.map((one) => toRow(one).type?.value)).toEqual([
    'http',
    'all',
    undefined,
    undefined,
    undefined,
  ]);
});

test('adds the new rule before it removes the old one', () => {
  const saved = [rule('a', {}), rule('b', { FromPort: 22, ToPort: 22 })];
  const rows = saved.map(toRow);
  rows[0] = { ...rows[0]!, source: '10.0.0.0/8', peer: 'custom' };
  const commands = ruleCommands('sg-1', false, saved, rows);
  expect(names(commands)).toEqual(['AuthorizeSecurityGroupIngress', 'RevokeSecurityGroupIngress']);
  expect(commands[1]!.input).toEqual({ GroupId: 'sg-1', SecurityGroupRuleIds: ['a'] });
});

test('removes a rule first when only its description changes', () => {
  const saved = [rule('a', {})];
  const rows = [{ ...toRow(saved[0]!), description: 'web' }];
  expect(names(ruleCommands('sg-1', true, saved, rows))).toEqual([
    'RevokeSecurityGroupEgress',
    'AuthorizeSecurityGroupEgress',
  ]);
});

test('replaces only the routes that were edited', () => {
  const saved = [
    { DestinationCidrBlock: '10.0.0.0/16', GatewayId: 'local' },
    { DestinationCidrBlock: '0.0.0.0/0', GatewayId: 'igw-1' },
    { DestinationCidrBlock: '192.168.0.0/16', NatGatewayId: 'nat-1' },
  ];
  const rows = saved.map(toRouteRow);
  expect(routeCommands('rtb-1', saved, rows)).toEqual([]);
  rows[1] = { ...rows[1]!, kind: 'nat', target: 'nat-1' };
  const commands = routeCommands('rtb-1', saved, [rows[0]!, rows[1]]);
  expect(commands.map(({ operation, input }) => [operation, input])).toEqual([
    ['DeleteRoute', { RouteTableId: 'rtb-1', DestinationCidrBlock: '0.0.0.0/0' }],
    [
      'CreateRoute',
      { RouteTableId: 'rtb-1', DestinationCidrBlock: '0.0.0.0/0', NatGatewayId: 'nat-1' },
    ],
    ['DeleteRoute', { RouteTableId: 'rtb-1', DestinationCidrBlock: '192.168.0.0/16' }],
  ]);
});
