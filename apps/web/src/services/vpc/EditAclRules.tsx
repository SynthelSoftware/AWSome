import { ec2Inputs, type NetworkAclEntry } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Input from '@cloudscape-design/components/input';
import Select from '@cloudscape-design/components/select';
import { useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import {
  aclCommands,
  aclInput,
  isSameEntry,
  lastRule,
  nextNumber,
  toAclRow,
  type AclRow,
} from './aclRows.ts';
import { pathOf, useResource } from './ec2.ts';
import { VpcForm } from './parts.tsx';
import { protocolName } from './ports.ts';

const actions = [
  { value: 'allow', label: 'Allow' },
  { value: 'deny', label: 'Deny' },
];

export function EditAclRules() {
  const id = useParams().id!;
  const egress = useSearchParams()[0].get('side') === 'outbound';
  return (
    <Load query={useResource('networkAcl', id)} what="network ACL" fresh>
      {(acl) =>
        acl ? (
          <AclForm
            id={id}
            egress={egress}
            saved={(acl.Entries ?? [])
              .filter((entry) => entry.Egress === egress && entry.RuleNumber < lastRule)
              .sort((a, b) => a.RuleNumber - b.RuleNumber)}
          />
        ) : (
          'This network ACL does not exist.'
        )
      }
    </Load>
  );
}

function AclForm({ id, egress, saved }: { id: string; egress: boolean; saved: NetworkAclEntry[] }) {
  const [rows, setRows] = useState(() => saved.map(toAclRow));
  const side = egress ? 'outbound' : 'inbound';
  const word = egress ? 'Destination' : 'Source';
  const commands = aclCommands(id, egress, saved, rows);
  const edit = (index: number, change: Partial<AclRow>) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));

  const problem = (row: AclRow) => {
    if (rows.some((other) => other !== row && other.number === row.number)) {
      return { field: 'number', message: 'Use each rule number once.' };
    }
    if (isSameEntry(row)) return undefined;
    const input = aclInput(id, egress, row);
    const issue = ec2Inputs.CreateNetworkAclEntry.safeParse(input).error?.issues[0];
    if (!issue) return undefined;
    const path = String(issue.path[0]);
    const field = path === 'RuleNumber' ? 'number' : /Cidr/.test(path) ? 'source' : 'range';
    return { field, message: issue.message };
  };
  const twice = rows.some((row) => problem(row)?.message === 'Use each rule number once.');

  return (
    <VpcForm
      title={`Edit ${side} rules`}
      description={`For network ACL ${id}. The matching rule with the lowest number decides. Traffic that matches none is denied.`}
      commands={
        twice ? 'Use each rule number once.' : commands.length ? commands : 'Nothing has changed.'
      }
      success={`Successfully edited ${side} rules.`}
      returnTo={`${pathOf('networkAcl', id)}?tab=${side}`}
    >
      {(error) => {
        const errorIn = (name: string) => (row: AclRow) => {
          const found = error ? problem(row) : undefined;
          return found?.field === name ? found.message : undefined;
        };
        return (
          <>
            <AttributeEditor
              items={rows}
              empty={`This network ACL has no ${side} rules, so it denies everything.`}
              addButtonText="Add new rule"
              removeButtonText="Remove"
              removeButtonAriaLabel={(row) => `Remove rule ${rows.indexOf(row) + 1}`}
              gridLayout={[
                { breakpoint: 'm', rows: [[2, 3, 3, 4, 2]] },
                { rows: [[1], [1], [1], [1], [1]] },
              ]}
              onAddButtonClick={() =>
                setRows([
                  ...rows,
                  {
                    number: nextNumber(rows),
                    protocol: '-1',
                    range: '',
                    source: '0.0.0.0/0',
                    action: 'allow',
                  },
                ])
              }
              onRemoveButtonClick={({ detail }) =>
                setRows(rows.filter((_, index) => index !== detail.itemIndex))
              }
              definition={[
                {
                  label: 'Rule number',
                  errorText: errorIn('number'),
                  control: (row, index) => (
                    <Input
                      type="number"
                      ariaLabel={`Rule number of rule ${index + 1}`}
                      value={row.number}
                      onChange={({ detail }) => edit(index, { number: detail.value })}
                    />
                  ),
                },
                {
                  label: 'Protocol',
                  control: (row, index) => {
                    const codes = [...new Set(['-1', '6', '17', '1', '58', row.protocol])];
                    return (
                      <Select
                        ariaLabel={`Protocol of rule ${index + 1}`}
                        options={codes.map((value) => ({ value, label: protocolName(value) }))}
                        selectedOption={{ value: row.protocol, label: protocolName(row.protocol) }}
                        onChange={({ detail }) =>
                          edit(index, { protocol: detail.selectedOption.value!, range: '' })
                        }
                      />
                    );
                  },
                },
                {
                  label: 'Port range',
                  errorText: errorIn('range'),
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Port range of rule ${index + 1}`}
                      value={row.protocol === '6' || row.protocol === '17' ? row.range : 'All'}
                      disabled={row.protocol !== '6' && row.protocol !== '17'}
                      placeholder="8000-8100"
                      onChange={({ detail }) => edit(index, { range: detail.value })}
                    />
                  ),
                },
                {
                  label: word,
                  errorText: errorIn('source'),
                  control: (row, index) => (
                    <Input
                      ariaLabel={`${word} of rule ${index + 1}`}
                      value={row.source}
                      placeholder="0.0.0.0/0"
                      spellcheck={false}
                      onChange={({ detail }) => edit(index, { source: detail.value.trim() })}
                    />
                  ),
                },
                {
                  label: 'Allow/Deny',
                  control: (row, index) => (
                    <Select
                      ariaLabel={`Allow or deny of rule ${index + 1}`}
                      options={actions}
                      selectedOption={actions.find(({ value }) => value === row.action)!}
                      onChange={({ detail }) =>
                        edit(index, { action: detail.selectedOption.value as 'allow' })
                      }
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
