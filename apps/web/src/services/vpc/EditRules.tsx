import { ec2Inputs, type SecurityGroupRule } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Input from '@cloudscape-design/components/input';
import Select from '@cloudscape-design/components/select';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { label, pathOf, useInVpc, useResource, useRules } from './ec2.ts';
import { VpcForm } from './parts.tsx';
import { protocolName, showPorts } from './ports.ts';
import {
  anywhere,
  emptyRow,
  peers,
  ruleCommands,
  ruleTypes,
  same,
  toPermission,
  toRow,
  type RuleRow,
} from './rows.ts';

export function EditRules() {
  const groupId = useParams().id!;
  const egress = useSearchParams()[0].get('side') === 'outbound';
  return (
    <Load query={useResource('securityGroup', groupId)} what="security group">
      {(group) =>
        group ? (
          <LoadRules groupId={groupId} vpcId={group.VpcId} egress={egress} />
        ) : (
          'This security group does not exist.'
        )
      }
    </Load>
  );
}
interface RulesProps {
  groupId: string;
  vpcId: string;
  egress: boolean;
}
function LoadRules(props: RulesProps) {
  return (
    <Load query={useRules(props.groupId)} what="rules" fresh>
      {(rules) => (
        <RulesForm {...props} saved={rules.filter(({ IsEgress }) => IsEgress === props.egress)} />
      )}
    </Load>
  );
}

function RulesForm({ groupId, vpcId, egress, saved }: RulesProps & { saved: SecurityGroupRule[] }) {
  const [rows, setRows] = useState(() => saved.map(toRow));
  const groups = useInVpc('securityGroup', vpcId);
  const groupOptions = (groups.data ?? []).map((group) => ({
    value: group.Id,
    label: label(group),
  }));
  const side = egress ? 'outbound' : 'inbound';
  const word = egress ? 'Destination' : 'Source';
  const commands = ruleCommands(groupId, egress, saved, rows);
  const edit = (index: number, change: Partial<RuleRow>) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));

  const problem = (row: RuleRow) =>
    same(row)
      ? undefined
      : ec2Inputs.AuthorizeSecurityGroupIngress.safeParse({
          GroupId: groupId,
          IpPermissions: [toPermission(row)],
        }).error?.issues[0]?.message;
  const column = (message: string) =>
    /port/.test(message) ? 'range' : /description/.test(message) ? 'description' : 'source';

  return (
    <VpcForm
      title={`Edit ${side} rules`}
      description={`For security group ${groupId}. Rules only allow traffic. Everything else is refused.`}
      submitText="Save rules"
      commands={commands.length ? commands : 'Nothing has changed.'}
      success={`Successfully edited ${side} rules.`}
      returnTo={`${pathOf('securityGroup', groupId)}?tab=${side}`}
    >
      {(error) => {
        const errorIn = (name: string) => (row: RuleRow) => {
          const message = error && problem(row);
          return message && column(message) === name ? message : undefined;
        };
        return (
          <>
            <AttributeEditor
              items={rows}
              empty={`This security group has no ${side} rules.`}
              gridLayout={[
                { breakpoint: 'm', rows: [[3, 2, 3, 4, 4]] },
                { rows: [[1], [1], [1], [1], [1]] },
              ]}
              addButtonText="Add rule"
              removeButtonText="Delete"
              removeButtonAriaLabel={(row) => `Delete rule ${rows.indexOf(row) + 1}`}
              disableAddButton={rows.length >= 60}
              onAddButtonClick={() => setRows([...rows, emptyRow])}
              onRemoveButtonClick={({ detail }) =>
                setRows(rows.filter((_, index) => index !== detail.itemIndex))
              }
              definition={[
                {
                  label: 'Type',
                  control: (row, index) => (
                    <Select
                      ariaLabel={`Type of rule ${index + 1}`}
                      options={ruleTypes}
                      disabled={!row.type}
                      selectedOption={
                        row.type ?? { label: protocolName(row.saved?.IpProtocol ?? '') }
                      }
                      onChange={({ detail }) => {
                        const { value } = detail.selectedOption;
                        const type = ruleTypes.find((option) => option.value === value)!;
                        const range =
                          type.port === undefined ? '' : showPorts(type.port, type.port);
                        edit(index, { type, range });
                      }}
                    />
                  ),
                },
                {
                  label: 'Port range',
                  errorText: errorIn('range'),
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Port range of rule ${index + 1}`}
                      value={row.range}
                      disabled={!row.type || row.type.port !== undefined}
                      placeholder="8000-8100"
                      onChange={({ detail }) => edit(index, { range: detail.value })}
                    />
                  ),
                },
                {
                  label: `${word} type`,
                  control: (row, index) => (
                    <Select
                      ariaLabel={`${word} type of rule ${index + 1}`}
                      options={peers}
                      disabled={!row.type}
                      selectedOption={peers.find(({ value }) => value === row.peer)!}
                      onChange={({ detail }) => {
                        const peer = detail.selectedOption.value!;
                        edit(index, { peer, source: anywhere[peer] ?? '' });
                      }}
                    />
                  ),
                },
                {
                  label: word,
                  errorText: errorIn('source'),
                  control: (row, index) =>
                    row.peer === 'group' ? (
                      <Select
                        ariaLabel={`${word} of rule ${index + 1}`}
                        options={groupOptions}
                        disabled={!row.type}
                        // A group of another VPC is not in the list but must still be shown.
                        selectedOption={
                          groupOptions.find(({ value }) => value === row.source) ??
                          (row.source ? { value: row.source, label: row.source } : null)
                        }
                        placeholder="Choose a security group"
                        statusType={groups.isPending ? 'loading' : 'finished'}
                        empty="No security groups"
                        onChange={({ detail }) =>
                          edit(index, { source: detail.selectedOption.value! })
                        }
                      />
                    ) : (
                      <Input
                        ariaLabel={`${word} of rule ${index + 1}`}
                        value={row.source}
                        disabled={!row.type || row.peer !== 'custom'}
                        placeholder="10.0.0.0/16"
                        spellcheck={false}
                        onChange={({ detail }) => edit(index, { source: detail.value.trim() })}
                      />
                    ),
                },
                {
                  label: 'Description - optional',
                  errorText: errorIn('description'),
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Description of rule ${index + 1}`}
                      value={row.description}
                      disabled={!row.type}
                      onChange={({ detail }) => edit(index, { description: detail.value })}
                    />
                  ),
                },
              ]}
            />
            {error && !rows.some(problem) && <div role="alert">{error}</div>}
          </>
        );
      }}
    </VpcForm>
  );
}
