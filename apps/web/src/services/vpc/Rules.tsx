import type { NetworkAclEntry, SecurityGroupRule } from '@awsome/shared';
import type { UseQueryResult } from '@tanstack/react-query';
import { ResourceTable } from '../../ResourceTable.tsx';
import { lastRule } from './aclRows.ts';
import { pathOf, useRules } from './ec2.ts';
import { LinkButton, ResourceLink } from './parts.tsx';
import { protocolName, showPorts } from './ports.ts';

const sideOf = (egress: boolean) => (egress ? 'outbound' : 'inbound');

export function GroupRules({ groupId, egress }: { groupId: string; egress: boolean }) {
  const all = useRules(groupId);
  const side = sideOf(egress);
  const query = {
    ...all,
    data: all.data?.filter(({ IsEgress }) => IsEgress === egress),
  } as UseQueryResult<SecurityGroupRule[]>;
  return (
    <ResourceTable
      id="vpc.group-rules"
      title={egress ? 'Outbound rules' : 'Inbound rules'}
      description="Rules only allow traffic. Everything else is refused."
      singular={`${side} rule`}
      plural={`${side} rules`}
      query={query}
      keyOf={(rule) => rule.SecurityGroupRuleId}
      nameOf={(rule) => rule.SecurityGroupRuleId}
      columns={[
        { id: 'id', header: 'Rule ID', cell: (rule) => rule.SecurityGroupRuleId },
        {
          id: 'protocol',
          header: 'Protocol',
          cell: ({ IpProtocol }) => protocolName(IpProtocol),
          sortingField: 'IpProtocol',
        },
        {
          id: 'ports',
          header: 'Port range',
          cell: ({ FromPort, ToPort }) => showPorts(FromPort, ToPort),
          sortingField: 'FromPort',
        },
        {
          id: 'source',
          header: egress ? 'Destination' : 'Source',
          cell: (rule) =>
            rule.ReferencedGroupInfo ? (
              <ResourceLink kind="securityGroup" id={rule.ReferencedGroupInfo.GroupId} />
            ) : (
              (rule.CidrIpv4 ?? rule.CidrIpv6 ?? rule.PrefixListId ?? '-')
            ),
        },
        {
          id: 'description',
          header: 'Description',
          cell: ({ Description }) => Description || '-',
          sortingField: 'Description',
        },
      ]}
      actions={() => (
        <LinkButton href={`${pathOf('securityGroup', groupId)}/edit-rules?side=${side}`}>
          {`Edit ${side} rules`}
        </LinkButton>
      )}
    />
  );
}

export function AclRules({
  aclId,
  entries,
  egress,
}: {
  aclId: string;
  entries: UseQueryResult<NetworkAclEntry[]>;
  egress: boolean;
}) {
  const side = sideOf(egress);
  const query = {
    ...entries,
    data: entries.data?.filter((entry) => entry.Egress === egress),
  } as typeof entries;
  return (
    <ResourceTable
      id="vpc.acl-rules"
      title={egress ? 'Outbound rules' : 'Inbound rules'}
      description="The matching rule with the lowest number decides."
      singular={`${side} rule`}
      plural={`${side} rules`}
      query={query}
      keyOf={(entry) => `${entry.RuleNumber} ${entry.Ipv6CidrBlock ? 'IPv6' : ''}`}
      nameOf={(entry) => `rule ${entry.RuleNumber}`}
      columns={[
        {
          id: 'number',
          header: 'Rule number',
          cell: ({ RuleNumber }) => (RuleNumber >= lastRule ? '*' : RuleNumber),
          sortingField: 'RuleNumber',
        },
        { id: 'protocol', header: 'Protocol', cell: ({ Protocol }) => protocolName(Protocol) },
        {
          id: 'ports',
          header: 'Port range',
          cell: ({ PortRange }) => showPorts(PortRange?.From, PortRange?.To),
        },
        {
          id: 'source',
          header: egress ? 'Destination' : 'Source',
          cell: ({ CidrBlock, Ipv6CidrBlock }) => CidrBlock ?? Ipv6CidrBlock ?? '-',
        },
        {
          id: 'action',
          header: 'Allow/Deny',
          cell: ({ RuleAction }) => (RuleAction === 'allow' ? 'Allow' : 'Deny'),
          sortingField: 'RuleAction',
        },
      ]}
      actions={() => (
        <LinkButton href={`${pathOf('networkAcl', aclId)}/edit-rules?side=${side}`}>
          {`Edit ${side} rules`}
        </LinkButton>
      )}
    />
  );
}
