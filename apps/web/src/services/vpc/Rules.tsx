import type { NetworkAclEntry, SecurityGroupRule } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { command, pathOf, useResource, useRules } from './ec2.ts';
import { LinkButton, ResourceLink, Stack, TextField, VpcAction, VpcForm } from './parts.tsx';
import { protocolName, readPorts, showPorts } from './ports.ts';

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
