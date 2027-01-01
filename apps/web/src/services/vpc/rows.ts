import type { Route, SecurityGroupRule } from '@awsome/shared';
import type { Command } from '../../commands.ts';
import { readPorts, showPorts } from './ports.ts';

const make = (operation: string, input: object): Command => ({ operation, input });
export const revokeRules = (GroupId: string, egress: boolean, SecurityGroupRuleIds: string[]) =>
  make(egress ? 'RevokeSecurityGroupEgress' : 'RevokeSecurityGroupIngress', {
    GroupId,
    SecurityGroupRuleIds,
  });

export interface RuleType {
  value: string;
  label: string;
  protocol: string;
  /** Fixed ports. Without them the user enters the ports. */
  port?: number;
}
export const ruleTypes: RuleType[] = [
  { value: 'tcp', label: 'Custom TCP', protocol: 'tcp' },
  { value: 'udp', label: 'Custom UDP', protocol: 'udp' },
  { value: 'icmp', label: 'All ICMP - IPv4', protocol: 'icmp', port: -1 },
  { value: 'icmpv6', label: 'All ICMP - IPv6', protocol: 'icmpv6', port: -1 },
  { value: 'all', label: 'All traffic', protocol: '-1', port: -1 },
  { value: 'ssh', label: 'SSH', protocol: 'tcp', port: 22 },
  { value: 'http', label: 'HTTP', protocol: 'tcp', port: 80 },
  { value: 'https', label: 'HTTPS', protocol: 'tcp', port: 443 },
  { value: 'mysql', label: 'MySQL/Aurora', protocol: 'tcp', port: 3306 },
  { value: 'postgresql', label: 'PostgreSQL', protocol: 'tcp', port: 5432 },
];
export const peers = [
  { value: 'custom', label: 'Custom' },
  { value: 'ipv4', label: 'Anywhere-IPv4' },
  { value: 'ipv6', label: 'Anywhere-IPv6' },
  { value: 'group', label: 'Security group' },
];
export const anywhere: Record<string, string> = { ipv4: '0.0.0.0/0', ipv6: '::/0' };

export interface RuleRow {
  /** The saved rule this row came from. */
  saved?: SecurityGroupRule;
  /** No type means a rule that can only be kept or deleted, such as one for a prefix list. */
  type?: RuleType;
  range: string;
  peer: string;
  /** A CIDR block or the ID of a security group. */
  source: string;
  description: string;
}
export const emptyRow: RuleRow = {
  type: ruleTypes[0]!,
  range: '',
  peer: 'custom',
  source: '',
  description: '',
};

export function toRow(rule: SecurityGroupRule): RuleRow {
  const { FromPort = -1, ToPort = -1, CidrIpv4, CidrIpv6, ReferencedGroupInfo } = rule;
  const sameProtocol = ruleTypes.filter(({ protocol }) => protocol === rule.IpProtocol);
  const type =
    sameProtocol.find(({ port }) => port === FromPort && port === ToPort) ??
    sameProtocol.find(({ port }) => port === undefined);
  const source = CidrIpv4 ?? CidrIpv6 ?? ReferencedGroupInfo?.GroupId;
  return {
    saved: rule,
    ...(type && source && { type }),
    range: showPorts(FromPort, ToPort),
    peer: ReferencedGroupInfo
      ? 'group'
      : (Object.keys(anywhere).find((key) => anywhere[key] === source) ?? 'custom'),
    source: source ?? rule.PrefixListId ?? '-',
    description: rule.Description ?? '',
  };
}

export function toPermission({ type, range, peer, source, description }: RuleRow) {
  const [from, to] = type?.port === undefined ? (readPorts(range) ?? []) : [type.port, type.port];
  const text = description ? { Description: description } : {};
  const all = type?.protocol === '-1';
  return {
    IpProtocol: type?.protocol ?? '',
    ...(from !== undefined && !all && { FromPort: from, ToPort: to }),
    ...(peer === 'group'
      ? { UserIdGroupPairs: [{ GroupId: source, ...text }] }
      : source.includes(':')
        ? { Ipv6Ranges: [{ CidrIpv6: source, ...text }] }
        : { IpRanges: [{ CidrIp: source, ...text }] }),
  };
}
const what = (row: RuleRow) => JSON.stringify(toPermission({ ...row, description: '' }));
export const same = (row: RuleRow) => {
  if (!row.saved || !row.type) return row.saved !== undefined;
  const before = toRow(row.saved);
  return what(before) === what(row) && before.description === row.description;
};

/**
 * Only edited rules are replaced. New rules come before removals, so a mistake AWS refuses does not
 * close a port. A rule that differs only in its description must go first, or it is a duplicate.
 */
export function ruleCommands(
  GroupId: string,
  egress: boolean,
  saved: SecurityGroupRule[],
  rows: RuleRow[],
): Command[] {
  const kept = new Set(rows.filter(same).map((row) => row.saved!.SecurityGroupRuleId));
  const added = rows.filter((row) => !same(row));
  const gone = saved.filter((rule) => !kept.has(rule.SecurityGroupRuleId));
  const wanted = new Set(added.map(what));
  const first = gone.filter((rule) => wanted.has(what(toRow(rule))));
  const last = gone.filter((rule) => !first.includes(rule));
  const remove = (rules: SecurityGroupRule[]) =>
    rules.length
      ? [
          revokeRules(
            GroupId,
            egress,
            rules.map((rule) => rule.SecurityGroupRuleId),
          ),
        ]
      : [];
  return [
    ...remove(first),
    ...(added.length
      ? [
          make(egress ? 'AuthorizeSecurityGroupEgress' : 'AuthorizeSecurityGroupIngress', {
            GroupId,
            IpPermissions: added.map(toPermission),
          }),
        ]
      : []),
    ...remove(last),
  ];
}

export const destination = (route: Route) =>
  route.DestinationCidrBlock ??
  route.DestinationIpv6CidrBlock ??
  route.DestinationPrefixListId ??
  '-';

export const targets = [
  { value: 'igw', label: 'Internet Gateway' },
  { value: 'nat', label: 'NAT Gateway' },
];
export interface RouteRow {
  saved?: Route;
  destination: string;
  /** No kind means a route that can only be kept or deleted, or the local route. */
  kind?: string;
  target: string;
}
const targetOf = (route: Route) =>
  route.NatGatewayId ??
  route.GatewayId ??
  route.InstanceId ??
  route.NetworkInterfaceId ??
  route.TransitGatewayId ??
  route.VpcPeeringConnectionId ??
  '-';
export function toRouteRow(route: Route): RouteRow {
  const target = targetOf(route);
  const kind = targets.find(({ value }) => target.startsWith(`${value}-`))?.value;
  return {
    saved: route,
    destination: destination(route),
    ...(kind && route.DestinationCidrBlock && { kind }),
    target,
  };
}
export const isSame = ({ saved, destination: to, target }: RouteRow) =>
  saved !== undefined && destination(saved) === to && targetOf(saved) === target;
export const createInput = (RouteTableId: string, row: RouteRow) => ({
  RouteTableId,
  DestinationCidrBlock: row.destination,
  [row.kind === 'nat' ? 'NatGatewayId' : 'GatewayId']: row.target,
});

/**
 * Only edited routes are replaced. A destination can have one route, so a route to the same
 * destination is deleted before its replacement. Other deletions wait until the new routes exist.
 */
export function routeCommands(RouteTableId: string, saved: Route[], rows: RouteRow[]): Command[] {
  const kept = new Set(rows.filter(isSame).map((row) => row.saved));
  const added = rows.filter((row) => !isSame(row));
  const gone = saved.filter((route) => !kept.has(route));
  const replaced = (route: Route) => added.some((row) => row.destination === destination(route));
  const remove = (route: Route) =>
    make('DeleteRoute', {
      RouteTableId,
      ...(route.DestinationCidrBlock
        ? { DestinationCidrBlock: route.DestinationCidrBlock }
        : { DestinationIpv6CidrBlock: route.DestinationIpv6CidrBlock }),
    });
  return [
    ...gone.filter(replaced).map(remove),
    ...added.map((row) => make('CreateRoute', createInput(RouteTableId, row))),
    ...gone.filter((route) => !replaced(route)).map(remove),
  ];
}
