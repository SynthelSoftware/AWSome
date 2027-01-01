import type { NetworkAclEntry, SecurityGroupRule } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { command, pathOf, revoke, useResource, useRules } from './ec2.ts';
import { LinkButton, Pick, ResourceLink, Stack, TextField, VpcAction, VpcForm } from './parts.tsx';

const ports = (from: number | undefined, to: number | undefined) =>
  from === undefined || from === -1 ? 'All' : from === to ? String(from) : `${from} - ${to}`;

const protocolNames: Record<string, string> = {
  '-1': 'All',
  '1': 'ICMP',
  '6': 'TCP',
  '17': 'UDP',
  '58': 'ICMPv6',
};
const protocolName = (protocol: string) => protocolNames[protocol] ?? protocol.toUpperCase();

/** Reads "80" or "8000-8100". */
function readPorts(text: string): [number, number] | undefined {
  const match = /^\s*(\d+)\s*(?:-\s*(\d+)\s*)?$/.exec(text);
  return match ? [Number(match[1]), Number(match[2] ?? match[1])] : undefined;
}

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
      selection="multi"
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
          cell: ({ FromPort, ToPort }) => ports(FromPort, ToPort),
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
      actions={(selected) => (
        <>
          <VpcAction
            button="Delete"
            disabled={!selected.length}
            title={`Delete ${side} rules?`}
            commands={[
              revoke(
                groupId,
                egress,
                selected.map((rule) => rule.SecurityGroupRuleId),
              ),
            ]}
            success={`Successfully deleted ${side} rules.`}
          >
            Traffic that only {selected.length === 1 ? 'this rule allows' : 'these rules allow'}{' '}
            will be refused. This cannot be undone.
          </VpcAction>
          <LinkButton href={`${pathOf('securityGroup', groupId)}/add-rule?side=${side}`}>
            Add rule
          </LinkButton>
        </>
      )}
    />
  );
}

interface RuleType {
  value: string;
  label: string;
  protocol: string;
  /** Fixed ports. Without them the user enters the ports. */
  port?: number;
}
const ruleTypes: [RuleType, ...RuleType[]] = [
  { value: 'tcp', label: 'Custom TCP', protocol: 'tcp' },
  { value: 'udp', label: 'Custom UDP', protocol: 'udp' },
  { value: 'icmp', label: 'All ICMP - IPv4', protocol: 'icmp', port: -1 },
  { value: 'icmpv6', label: 'All ICMP - IPv6', protocol: 'icmpv6', port: -1 },
  { value: 'all', label: 'All traffic', protocol: '-1' },
  { value: 'ssh', label: 'SSH', protocol: 'tcp', port: 22 },
  { value: 'http', label: 'HTTP', protocol: 'tcp', port: 80 },
  { value: 'https', label: 'HTTPS', protocol: 'tcp', port: 443 },
  { value: 'mysql', label: 'MySQL/Aurora', protocol: 'tcp', port: 3306 },
  { value: 'postgresql', label: 'PostgreSQL', protocol: 'tcp', port: 5432 },
];
const peers = [
  { value: 'ipv4', label: 'Anywhere (IPv4)' },
  { value: 'ipv6', label: 'Anywhere (IPv6)' },
  { value: 'cidr', label: 'Custom CIDR block' },
  { value: 'group', label: 'Security group' },
];

export function AddGroupRule() {
  const groupId = useParams().id!;
  const egress = useSearchParams()[0].get('side') === 'outbound';
  const group = useResource('securityGroup', groupId);
  const [type, setType] = useState(ruleTypes[0]);
  const [range, setRange] = useState('');
  const [peer, setPeer] = useState('cidr');
  const [cidr, setCidr] = useState('');
  const [other, setOther] = useState('');
  const [description, setDescription] = useState('');
  const word = egress ? 'Destination' : 'Source';
  const asksPorts = type.protocol !== '-1' && type.port === undefined;
  const [from, to] = type.port === undefined ? (readPorts(range) ?? []) : [type.port, type.port];

  const text = description ? { Description: description } : {};
  const block = peer === 'ipv4' ? '0.0.0.0/0' : peer === 'ipv6' ? '::/0' : cidr;
  const permission = {
    IpProtocol: type.protocol,
    ...(from !== undefined && { FromPort: from, ToPort: to }),
    ...(peer === 'group'
      ? { UserIdGroupPairs: [{ GroupId: other, ...text }] }
      : block.includes(':')
        ? { Ipv6Ranges: [{ CidrIpv6: block, ...text }] }
        : { IpRanges: [{ CidrIp: block, ...text }] }),
  };
  return (
    <VpcForm
      title={`Add ${sideOf(egress)} rule`}
      description={`For security group ${groupId}`}
      submitText="Add rule"
      commands={[
        command(egress ? 'AuthorizeSecurityGroupEgress' : 'AuthorizeSecurityGroupIngress', {
          GroupId: groupId,
          IpPermissions: [permission],
        } as never),
      ]}
      success={`Successfully added ${egress ? 'an outbound' : 'an inbound'} rule.`}
      returnTo={`${pathOf('securityGroup', groupId)}?tab=${sideOf(egress)}`}
    >
      {(error) => {
        const aboutPorts = error && /port/.test(error) ? error : undefined;
        const aboutText = error && /description/.test(error) ? error : undefined;
        const aboutPeer = aboutPorts || aboutText ? undefined : error;
        return (
          <Stack>
            <FormField label="Type">
              <Select
                options={ruleTypes}
                selectedOption={type}
                onChange={({ detail }) =>
                  setType(ruleTypes.find(({ value }) => value === detail.selectedOption.value)!)
                }
              />
            </FormField>
            {asksPorts && (
              <TextField
                title="Port range"
                value={range}
                onChange={setRange}
                constraint="One port, such as 8080, or a range, such as 8000-8100."
                error={aboutPorts}
              />
            )}
            <FormField label={`${word} type`}>
              <Select
                options={peers}
                selectedOption={peers.find(({ value }) => value === peer)!}
                onChange={({ detail }) => setPeer(detail.selectedOption.value!)}
              />
            </FormField>
            {peer === 'cidr' && (
              <TextField
                title={word}
                value={cidr}
                onChange={setCidr}
                placeholder="10.0.0.0/16"
                error={aboutPeer}
              />
            )}
            {peer === 'group' && group.data && (
              <Pick
                kind="securityGroup"
                title={word}
                value={other}
                onChange={setOther}
                filter={['vpc-id', group.data.VpcId]}
                error={aboutPeer}
              />
            )}
            <TextField
              title="Description - optional"
              value={description}
              onChange={setDescription}
              error={aboutText}
            />
          </Stack>
        );
      }}
    </VpcForm>
  );
}

/** AWS ends every network ACL with this rule, which refuses what no other rule matched. */
const lastRule = 32_767;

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
  const page = `${pathOf('networkAcl', aclId)}/rule?side=${side}`;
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
      selection="single"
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
          cell: ({ PortRange }) => ports(PortRange?.From, PortRange?.To),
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
      actions={([entry]) => {
        const fixed = !entry || entry.RuleNumber >= lastRule;
        const reason = entry && fixed ? 'This rule is part of every network ACL.' : undefined;
        return (
          <>
            <VpcAction
              button="Delete"
              disabled={fixed}
              disabledReason={reason}
              title={`Delete ${side} rule ${entry?.RuleNumber ?? ''}?`}
              commands={
                entry
                  ? [
                      command('DeleteNetworkAclEntry', {
                        NetworkAclId: aclId,
                        RuleNumber: entry.RuleNumber,
                        Egress: egress,
                      }),
                    ]
                  : []
              }
              success={`Successfully deleted rule ${entry?.RuleNumber ?? ''}.`}
            >
              This cannot be undone.
            </VpcAction>
            {!fixed && <LinkButton href={`${page}&rule=${entry.RuleNumber}`}>Edit</LinkButton>}
            <LinkButton href={page}>Add rule</LinkButton>
          </>
        );
      }}
    />
  );
}

/** Adds a rule, or edits the one named in the address. */
export function AclRule() {
  const aclId = useParams().id!;
  const [params] = useSearchParams();
  const egress = params.get('side') === 'outbound';
  const number = params.get('rule');
  return (
    <Load query={useResource('networkAcl', aclId)} what="network ACL" fresh>
      {(acl) => {
        const entries = (acl?.Entries ?? []).filter((entry) => entry.Egress === egress);
        const current = entries.find(({ RuleNumber }) => String(RuleNumber) === number);
        return <AclRuleForm aclId={aclId} egress={egress} entries={entries} current={current} />;
      }}
    </Load>
  );
}

interface AclRuleProps {
  aclId: string;
  egress: boolean;
  entries: NetworkAclEntry[];
  current: NetworkAclEntry | undefined;
}
function AclRuleForm({ aclId, egress, entries, current }: AclRuleProps) {
  // AWS advises leaving gaps between numbers, so that rules can be added in between.
  const highest = Math.max(0, ...entries.map((e) => e.RuleNumber).filter((n) => n < lastRule));
  const [number, setNumber] = useState(
    String(current?.RuleNumber ?? (Math.floor(highest / 100) + 1) * 100),
  );
  const [protocol, setProtocol] = useState(current?.Protocol ?? '-1');
  const [range, setRange] = useState(
    current?.PortRange ? `${current.PortRange.From}-${current.PortRange.To}` : '',
  );
  const [cidr, setCidr] = useState(current?.CidrBlock ?? current?.Ipv6CidrBlock ?? '');
  const [action, setAction] = useState<'allow' | 'deny'>(current?.RuleAction ?? 'allow');
  const word = egress ? 'Destination' : 'Source';
  const codes = [...new Set(['-1', '6', '17', '1', '58', protocol])];
  const options = codes.map((value) => ({ value, label: protocolName(value) }));
  const asksPorts = protocol === '6' || protocol === '17';
  const read = asksPorts ? readPorts(range) : undefined;
  const input = {
    NetworkAclId: aclId,
    RuleNumber: number ? Number(number) : Number.NaN,
    Protocol: protocol,
    RuleAction: action,
    Egress: egress,
    ...(cidr.includes(':') ? { Ipv6CidrBlock: cidr } : { CidrBlock: cidr }),
    ...(read && { PortRange: { From: read[0], To: read[1] } }),
    // All types and codes, unless the rule already had its own.
    ...((protocol === '1' || protocol === '58') && {
      Icmp: current?.Icmp ?? { Type: -1, Code: -1 },
    }),
  };
  return (
    <VpcForm
      title={current ? `Edit ${sideOf(egress)} rule ${number}` : `Add ${sideOf(egress)} rule`}
      description={`For network ACL ${aclId}`}
      submitText={current ? 'Save changes' : 'Add rule'}
      commands={[command(current ? 'ReplaceNetworkAclEntry' : 'CreateNetworkAclEntry', input)]}
      success={`Successfully saved rule ${number}.`}
      returnTo={`${pathOf('networkAcl', aclId)}?tab=${sideOf(egress)}`}
    >
      {(error, field) => (
        <Stack>
          {!current && (
            <TextField
              number
              title="Rule number"
              value={number}
              onChange={setNumber}
              constraint="From 1 to 32766. Lower numbers are checked first."
              error={field === 'RuleNumber' ? error : undefined}
            />
          )}
          <FormField label="Protocol">
            <Select
              options={options}
              selectedOption={options.find(({ value }) => value === protocol)!}
              onChange={({ detail }) => setProtocol(detail.selectedOption.value!)}
            />
          </FormField>
          {asksPorts && (
            <TextField
              title="Port range"
              value={range}
              onChange={setRange}
              constraint="One port, such as 8080, or a range, such as 8000-8100."
              error={field === undefined || field === 'PortRange' ? error : undefined}
            />
          )}
          <TextField
            title={word}
            value={cidr}
            onChange={setCidr}
            placeholder="0.0.0.0/0"
            error={/Cidr/.test(field ?? '') ? error : undefined}
          />
          <FormField label="Allow or deny">
            <RadioGroup
              value={action}
              onChange={({ detail }) => setAction(detail.value as 'allow')}
              items={[
                { value: 'allow', label: 'Allow' },
                { value: 'deny', label: 'Deny' },
              ]}
            />
          </FormField>
        </Stack>
      )}
    </VpcForm>
  );
}
