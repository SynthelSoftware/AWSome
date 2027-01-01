import type { NetworkAclEntry } from '@awsome/shared';
import type { Command } from '../../commands.ts';
import { readPorts, showPorts } from './ports.ts';

/** AWS ends every network ACL with this rule, which refuses what no other rule matched. */
export const lastRule = 32_767;

export interface AclRow {
  saved?: NetworkAclEntry;
  number: string;
  protocol: string;
  range: string;
  source: string;
  action: 'allow' | 'deny';
}
export const toAclRow = (entry: NetworkAclEntry): AclRow => ({
  saved: entry,
  number: String(entry.RuleNumber),
  protocol: entry.Protocol,
  range: entry.PortRange ? showPorts(entry.PortRange.From, entry.PortRange.To) : '',
  source: entry.CidrBlock ?? entry.Ipv6CidrBlock ?? '',
  action: entry.RuleAction,
});
const { stringify } = JSON;
const fields = ({ number, protocol, range, source, action }: AclRow) =>
  stringify([number, protocol, range, source, action]);
export const isSameEntry = (row: AclRow) =>
  row.saved !== undefined && fields(toAclRow(row.saved)) === fields(row);

/** AWS advises leaving gaps between numbers, so that rules can be added in between. */
export const nextNumber = (rows: AclRow[]) =>
  String((Math.floor(Math.max(0, ...rows.map(({ number }) => Number(number))) / 100) + 1) * 100);

export function aclInput(NetworkAclId: string, Egress: boolean, row: AclRow) {
  const { protocol, source } = row;
  const ports = protocol === '6' || protocol === '17' ? readPorts(row.range) : undefined;
  // The type and code are kept when the rule already had its own.
  const icmp = row.saved?.Protocol === protocol ? row.saved.Icmp : undefined;
  return {
    NetworkAclId,
    RuleNumber: row.number ? Number(row.number) : Number.NaN,
    Protocol: protocol,
    RuleAction: row.action,
    Egress,
    ...(source.includes(':') ? { Ipv6CidrBlock: source } : { CidrBlock: source }),
    ...(ports && { PortRange: { From: ports[0], To: ports[1] } }),
    ...((protocol === '1' || protocol === '58') && { Icmp: icmp ?? { Type: -1, Code: -1 } }),
  };
}

/** A rule is known by its number: edited rules are replaced, and only missing numbers deleted. */
export function aclCommands(
  id: string,
  egress: boolean,
  saved: NetworkAclEntry[],
  rows: AclRow[],
): Command[] {
  const numbers = new Set(saved.map(({ RuleNumber }) => String(RuleNumber)));
  const unchanged = (row: AclRow) =>
    saved.some(
      (entry) => String(entry.RuleNumber) === row.number && fields(toAclRow(entry)) === fields(row),
    );
  return [
    ...rows
      .filter((row) => !unchanged(row))
      .map((row) => ({
        operation: numbers.has(row.number) ? 'ReplaceNetworkAclEntry' : 'CreateNetworkAclEntry',
        input: aclInput(id, egress, row),
      })),
    ...saved
      .filter(({ RuleNumber }) => !rows.some(({ number }) => number === String(RuleNumber)))
      .map(({ RuleNumber }) => ({
        operation: 'DeleteNetworkAclEntry',
        input: { NetworkAclId: id, RuleNumber, Egress: egress },
      })),
  ];
}
