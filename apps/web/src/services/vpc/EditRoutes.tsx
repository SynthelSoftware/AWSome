import { ec2Inputs, type Route } from '@awsome/shared';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Input from '@cloudscape-design/components/input';
import Select from '@cloudscape-design/components/select';
import { useState } from 'react';
import { useParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { label, pathOf, useInVpc, useResource } from './ec2.ts';
import { VpcForm } from './parts.tsx';
import { createInput, isSame, routeCommands, targets, toRouteRow, type RouteRow } from './rows.ts';

export function EditRoutes() {
  const id = useParams().id!;
  return (
    <Load query={useResource('routeTable', id)} what="route table" fresh>
      {(table) =>
        table ? (
          <RoutesForm id={id} vpcId={table.VpcId} saved={table.Routes ?? []} />
        ) : (
          'This route table does not exist.'
        )
      }
    </Load>
  );
}

function RoutesForm({ id, vpcId, saved }: { id: string; vpcId: string; saved: Route[] }) {
  const [rows, setRows] = useState(() => saved.map(toRouteRow));
  const gateways = useInVpc('internetGateway', vpcId);
  const nats = useInVpc('natGateway', vpcId);
  const choices: Record<string, { value: string; label: string }[]> = {
    igw: (gateways.data ?? []).map((one) => ({ value: one.Id, label: label(one) })),
    nat: (nats.data ?? [])
      .filter(({ State }) => State === 'available' || State === 'pending')
      .map((one) => ({ value: one.Id, label: label(one) })),
  };
  const commands = routeCommands(id, saved, rows);
  const edit = (index: number, change: Partial<RouteRow>) =>
    setRows(rows.map((row, other) => (other === index ? { ...row, ...change } : row)));
  const problem = (row: RouteRow) => {
    if (isSame(row)) return undefined;
    const issue = ec2Inputs.CreateRoute.safeParse(createInput(id, row)).error?.issues[0];
    return issue && { message: issue.message, inDestination: /Cidr/.test(String(issue.path[0])) };
  };

  return (
    <VpcForm
      title="Edit routes"
      description={`For route table ${id}. The most specific destination decides where traffic goes.`}
      commands={commands.length ? commands : 'Nothing has changed.'}
      success="Successfully edited routes."
      returnTo={pathOf('routeTable', id)}
    >
      {(error) => {
        const errorIn = (wanted: boolean) => (row: RouteRow) => {
          const found = error ? problem(row) : undefined;
          return found?.inDestination === wanted ? found.message : undefined;
        };
        return (
          <>
            <AttributeEditor
              items={rows}
              empty="This route table has no routes."
              addButtonText="Add route"
              removeButtonText="Remove"
              removeButtonAriaLabel={(row) => `Remove route ${rows.indexOf(row) + 1}`}
              isItemRemovable={(row) =>
                row.target !== 'local' && !row.saved?.DestinationPrefixListId
              }
              onAddButtonClick={() =>
                setRows([...rows, { destination: '', kind: 'igw', target: '' }])
              }
              onRemoveButtonClick={({ detail }) =>
                setRows(rows.filter((_, index) => index !== detail.itemIndex))
              }
              definition={[
                {
                  label: 'Destination',
                  errorText: errorIn(true),
                  control: (row, index) => (
                    <Input
                      ariaLabel={`Destination of route ${index + 1}`}
                      value={row.destination}
                      disabled={!row.kind}
                      placeholder="0.0.0.0/0"
                      spellcheck={false}
                      onChange={({ detail }) => edit(index, { destination: detail.value.trim() })}
                    />
                  ),
                },
                {
                  label: 'Target type',
                  control: (row, index) => (
                    <Select
                      ariaLabel={`Target type of route ${index + 1}`}
                      options={targets}
                      disabled={!row.kind}
                      selectedOption={
                        targets.find(({ value }) => value === row.kind) ?? {
                          label: row.target === 'local' ? 'local' : 'Other',
                        }
                      }
                      onChange={({ detail }) =>
                        edit(index, { kind: detail.selectedOption.value!, target: '' })
                      }
                    />
                  ),
                },
                {
                  label: 'Target',
                  errorText: errorIn(false),
                  control: (row, index) => (
                    <Select
                      ariaLabel={`Target of route ${index + 1}`}
                      options={choices[row.kind ?? ''] ?? []}
                      disabled={!row.kind}
                      // A deleted gateway is not in the list but must still be shown.
                      selectedOption={
                        choices[row.kind ?? '']?.find(({ value }) => value === row.target) ??
                        (row.target ? { value: row.target, label: row.target } : null)
                      }
                      placeholder="Choose a target"
                      statusType={gateways.isPending || nats.isPending ? 'loading' : 'finished'}
                      empty="None in this VPC"
                      onChange={({ detail }) =>
                        edit(index, { target: detail.selectedOption.value! })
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
