import type { NetworkAclEntry } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  aclCommands,
  nextNumber,
  toAclRow,
} from '../../../../apps/web/src/services/vpc/aclRows.ts';

const entry = (RuleNumber: number, more: Partial<NetworkAclEntry> = {}): NetworkAclEntry => ({
  RuleNumber,
  Protocol: '6',
  RuleAction: 'allow',
  Egress: false,
  CidrBlock: '0.0.0.0/0',
  PortRange: { From: 80, To: 90 },
  ...more,
});

test('changes, adds and deletes network ACL rules by their number', () => {
  const ping = { Protocol: '1', Icmp: { Type: 8, Code: 0 } };
  const saved = [entry(100), entry(200), entry(300, ping)];
  const rows = saved.map(toAclRow);
  expect(aclCommands('acl-1', false, saved, rows)).toEqual([]);
  expect(nextNumber(rows)).toBe('400');

  const edited = [
    { ...rows[0]!, number: '150' },
    { ...rows[1]!, action: 'deny' as const },
    { ...rows[2]!, source: '10.0.0.0/8' },
  ];
  const commands = aclCommands('acl-1', false, saved, edited);
  expect(commands.map(({ operation }) => operation)).toEqual([
    'CreateNetworkAclEntry',
    'ReplaceNetworkAclEntry',
    'ReplaceNetworkAclEntry',
    'DeleteNetworkAclEntry',
  ]);
  // An edited ICMP rule keeps its type.
  expect(commands[2]!.input).toMatchObject({ RuleNumber: 300, Icmp: { Type: 8, Code: 0 } });
  expect(commands[3]!.input).toEqual({ NetworkAclId: 'acl-1', RuleNumber: 100, Egress: false });
});
