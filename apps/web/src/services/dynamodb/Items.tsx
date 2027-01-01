import type { DynamoItem, Table } from '@awsome/shared';
import { dynamodbInputs } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import AttributeEditor from '@cloudscape-design/components/attribute-editor';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import Select from '@cloudscape-design/components/select';
import SegmentedControl from '@cloudscape-design/components/segmented-control';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Toggle from '@cloudscape-design/components/toggle';
import { useInfiniteQuery, type UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { CliCommand } from '../../CliCommand.tsx';
import { JsonEditor } from '../../CodeEditor.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { LinkButton, SelectField, Stack, TextField } from '../../fields.tsx';
import { KindEdit } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { dynamodb, tables } from './dynamodb.tsx';
import {
  brief,
  filterConditions,
  fromPlainItem,
  keyNames,
  keyOfItem,
  sortConditions,
  toPlain,
  toRequest,
  typeOf,
  type Filter,
  type Search,
} from './items.ts';

const optionsOf = <Value extends string>(table: Record<Value, string>) =>
  (Object.entries(table) as [Value, string][]).map(([value, label]) => ({ value, label }));
const filterTypes = { S: 'String', N: 'Number', BOOL: 'Boolean' } as const;
const noSearch: Search = {
  mode: 'scan',
  index: '',
  partition: '',
  sortCondition: '=',
  sort: '',
  sortEnd: '',
  descending: false,
  filters: [],
};

export const Items = () => (
  <KindEdit kind={tables}>
    {(table, path) => <Explorer key={table.TableName} table={table} path={path} />}
  </KindEdit>
);
interface Props {
  table: Table;
  path: string;
}
function Explorer({ table, path }: Props) {
  const { region, key } = dynamodb.useRunner();
  const [search, setSearch] = useState(noSearch);
  const edit = (change: Partial<Search>) => setSearch({ ...search, ...change });
  // The page opens with a scan, as in AWS.
  const [running, setRunning] = useState(() => toRequest(table, noSearch));
  const [problem, setProblem] = useState<string>();
  const request = toRequest(table, search);
  const indexes = [...(table.GlobalSecondaryIndexes ?? []), ...(table.LocalSecondaryIndexes ?? [])];
  const keys = keyNames(
    (indexes.find(({ IndexName }) => IndexName === search.index) ?? table).KeySchema,
  );
  const query = useInfiniteQuery({
    queryKey: [...key, region, 'items', running],
    queryFn: ({ pageParam, signal }) => {
      if (typeof running === 'string') throw new Error(running);
      const input = { ...running.input, ...(pageParam && { ExclusiveStartKey: pageParam }) };
      return running.operation === 'Scan'
        ? dynamodb.call('Scan', region, input, signal)
        : dynamodb.call('Query', region, input as typeof running.input, signal);
    },
    initialPageParam: undefined as DynamoItem | undefined,
    getNextPageParam: (page) => page.LastEvaluatedKey,
  });
  const items = query.data?.pages.flatMap(({ Items: found = [] }) => found);
  const scanned = query.data?.pages.reduce((sum, { ScannedCount = 0 }) => sum + ScannedCount, 0);
  const tableKeys = keyNames(table.KeySchema);
  const keyText = (item: DynamoItem) => JSON.stringify(keyOfItem(table, item));
  const first = [tableKeys.partition, ...(tableKeys.sort ? [tableKeys.sort] : [])];
  const others = [...new Set((items ?? []).flatMap((item) => Object.keys(item)))].filter(
    (name) => !first.includes(name),
  );
  const setFilter = (index: number, change: Partial<Filter>) =>
    edit({
      filters: search.filters.map((old, at) => (at === index ? { ...old, ...change } : old)),
    });

  return (
    <Stack>
      <Header variant="h1" description={`Items of table ${table.TableName}`}>
        Explore table items
      </Header>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const next = typeof request === 'string' ? request : undefined;
          const invalid =
            typeof request !== 'string' &&
            dynamodbInputs[request.operation].safeParse(request.input).error?.issues[0];
          setProblem(next ?? (invalid ? 'A number in this search is not valid.' : undefined));
          if (next || invalid) return;
          if (JSON.stringify(request) === JSON.stringify(running)) void query.refetch();
          else setRunning(request);
        }}
      >
        <Container header={<Header variant="h2">Scan or query items</Header>}>
          <Stack>
            <SegmentedControl
              label="Scan or query"
              selectedId={search.mode}
              onChange={({ detail }) => edit({ mode: detail.selectedId as Search['mode'] })}
              options={[
                { id: 'scan', text: 'Scan' },
                { id: 'query', text: 'Query' },
              ]}
            />
            <SelectField
              title="Table or index"
              options={[
                { value: 'table', label: `Table: ${table.TableName}` },
                ...indexes.map(({ IndexName }) => ({
                  value: `index:${IndexName}`,
                  label: `Index: ${IndexName}`,
                })),
              ]}
              value={search.index ? `index:${search.index}` : 'table'}
              onChange={(value: string) =>
                edit({ index: value === 'table' ? '' : value.slice('index:'.length) })
              }
            />
            {search.mode === 'query' && (
              <>
                <TextField
                  title={`${keys.partition} (partition key)`}
                  value={search.partition}
                  onChange={(partition) => edit({ partition })}
                  error={problem && !search.partition ? problem : undefined}
                />
                {keys.sort && (
                  <SpaceBetween direction="horizontal" size="s">
                    <SelectField
                      title="Sort key condition"
                      options={optionsOf(sortConditions).filter(
                        ({ value }) => value !== 'begins_with' || typeOf(table, keys.sort!) !== 'N',
                      )}
                      value={search.sortCondition}
                      onChange={(sortCondition) => edit({ sortCondition })}
                    />
                    <TextField
                      title={`${keys.sort} (sort key) - optional`}
                      value={search.sort}
                      onChange={(sort) => edit({ sort })}
                    />
                    {search.sortCondition === 'between' && (
                      <TextField
                        title="And"
                        value={search.sortEnd}
                        onChange={(sortEnd) => edit({ sortEnd })}
                      />
                    )}
                  </SpaceBetween>
                )}
                <Toggle
                  checked={search.descending}
                  onChange={({ detail }) => edit({ descending: detail.checked })}
                >
                  Sort descending
                </Toggle>
              </>
            )}
            <FormField label="Filters - optional" stretch>
              <AttributeEditor
                items={search.filters}
                addButtonText="Add filter"
                removeButtonText="Remove"
                empty="No filters."
                onAddButtonClick={() =>
                  edit({
                    filters: [
                      ...search.filters,
                      { name: '', type: 'S', condition: '=', value: '' },
                    ],
                  })
                }
                onRemoveButtonClick={({ detail }) =>
                  edit({ filters: search.filters.filter((_, at) => at !== detail.itemIndex) })
                }
                definition={[
                  {
                    label: 'Attribute name',
                    control: (filter, index) => (
                      <Input
                        value={filter.name}
                        ariaLabel={`Attribute name ${index + 1}`}
                        onChange={({ detail }) => setFilter(index, { name: detail.value })}
                      />
                    ),
                  },
                  {
                    label: 'Condition',
                    control: (filter, index) => (
                      <Select
                        options={optionsOf(filterConditions)}
                        selectedOption={{
                          value: filter.condition,
                          label: filterConditions[filter.condition],
                        }}
                        ariaLabel={`Condition ${index + 1}`}
                        onChange={({ detail }) =>
                          setFilter(index, {
                            condition: detail.selectedOption.value as Filter['condition'],
                          })
                        }
                      />
                    ),
                  },
                  {
                    label: 'Type',
                    control: (filter, index) => (
                      <Select
                        options={optionsOf(filterTypes)}
                        selectedOption={{ value: filter.type, label: filterTypes[filter.type] }}
                        ariaLabel={`Type ${index + 1}`}
                        onChange={({ detail }) =>
                          setFilter(index, { type: detail.selectedOption.value as Filter['type'] })
                        }
                      />
                    ),
                  },
                  {
                    label: 'Value',
                    control: (filter, index) =>
                      filter.condition.endsWith('exists') ? (
                        '-'
                      ) : (
                        <Input
                          value={filter.value}
                          ariaLabel={`Value ${index + 1}`}
                          onChange={({ detail }) => setFilter(index, { value: detail.value })}
                        />
                      ),
                  },
                ]}
              />
            </FormField>
            {problem && <Alert type="error">{problem}</Alert>}
            {typeof request !== 'string' && (
              <CliCommand
                service="dynamodb"
                region={region}
                commands={[{ operation: request.operation, input: request.input }]}
              />
            )}
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="primary" loading={query.isFetching && !query.isFetchingNextPage}>
                Run
              </Button>
              <Button
                formAction="none"
                onClick={() => {
                  setSearch(noSearch);
                  setProblem(undefined);
                }}
              >
                Reset
              </Button>
            </SpaceBetween>
          </Stack>
        </Container>
      </form>
      <ResourceTable<DynamoItem>
        key={others.join()}
        id={`dynamodb.items.${table.TableName}`}
        unsorted
        title="Items returned"
        {...(scanned !== undefined && { description: `${scanned} items were read for this.` })}
        singular="item"
        plural="items"
        query={{ ...query, data: items } as unknown as UseQueryResult<DynamoItem[]>}
        selection="multi"
        keyOf={keyText}
        nameOf={(item) => Object.values(item).map(brief).join(' ')}
        actions={(selected) => (
          <>
            <dynamodb.Confirm
              button="Delete items"
              disabled={!selected.length}
              title={`Delete ${selected.length === 1 ? 'item' : `${selected.length} items`}?`}
              commands={selected.map((item) =>
                dynamodb.command('DeleteItem', {
                  TableName: table.TableName,
                  Key: keyOfItem(table, item),
                }),
              )}
              success="Successfully deleted."
            >
              This cannot be undone.
            </dynamodb.Confirm>
            <LinkButton primary href={`${path}/create-item`}>
              Create item
            </LinkButton>
          </>
        )}
        columns={[
          {
            id: tableKeys.partition,
            header: tableKeys.partition,
            cell: (item) => (
              <PageLink href={`${path}/item?key=${encodeURIComponent(keyText(item))}`}>
                {brief(item[tableKeys.partition])}
              </PageLink>
            ),
          },
          ...[...first.slice(1), ...others].map((name) => ({
            id: name,
            header: name,
            cell: (item: DynamoItem) => brief(item[name]),
          })),
        ]}
      />
      {query.hasNextPage && (
        <Button
          loading={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          fullWidth
        >
          Retrieve next page
        </Button>
      )}
    </Stack>
  );
}

export const CreateItem = () => (
  <KindEdit kind={tables}>
    {(table, path) => {
      const empty = table.KeySchema.map(({ AttributeName }) => {
        const type = typeOf(table, AttributeName);
        return [AttributeName, type === 'N' ? { N: '0' } : type === 'B' ? { B: '' } : { S: '' }];
      });
      return (
        <ItemForm table={table} path={path} start={Object.fromEntries(empty) as DynamoItem} isNew />
      );
    }}
  </KindEdit>
);
export const EditItem = () => (
  <KindEdit kind={tables}>{(table, path) => <ItemLoader table={table} path={path} />}</KindEdit>
);
function ItemLoader({ table, path }: Props) {
  const text = useSearchParams()[0].get('key') ?? '';
  const input = {
    TableName: table.TableName,
    Key: readJson(text) as DynamoItem,
    ConsistentRead: true as const,
  };
  const isValid = dynamodbInputs.GetItem.safeParse(input).success;
  const query = dynamodb.useCall('GetItem', input, { enabled: isValid });
  if (!isValid) return <ErrorAlert header="No item" error={new Error('The address is wrong.')} />;
  return (
    <Load query={query} what="item" fresh>
      {({ Item }) =>
        Item ? (
          <ItemForm table={table} path={path} start={Item} />
        ) : (
          <Alert type="error" header="The item was not found">
            It may have been deleted.
          </Alert>
        )
      }
    </Load>
  );
}

function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
const pretty = (value: unknown) => JSON.stringify(value, null, 2);
interface ItemProps extends Props {
  start: DynamoItem;
  isNew?: boolean;
}
function ItemForm({ table, path, start, isNew = false }: ItemProps) {
  const [typed, setTyped] = useState(true);
  const [text, setText] = useState(pretty(start));
  const parsed = readJson(text);
  const isObject = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
  const item = isObject ? (typed ? (parsed as DynamoItem) : fromPlainItem(parsed)) : undefined;
  const isValid = item && dynamodbInputs.PutItem.shape.Item.safeParse(item).success;
  const plain = isValid ? toPlain({ M: item }) : undefined;
  const keys = table.KeySchema.map(({ AttributeName }) => AttributeName);
  const missing = item && keys.find((name) => brief(item[name]) === '');
  const moved = !isNew && item && keys.find((name) => brief(item[name]) !== brief(start[name]));
  const problem = !isObject
    ? 'The item must be a JSON object.'
    : missing
      ? `Enter a value for the key ${missing}.`
      : moved
        ? `The key ${moved} of an item cannot be changed. Create another item instead.`
        : undefined;
  return (
    <dynamodb.Form
      title={isNew ? 'Create item' : 'Edit item'}
      description={`In table ${table.TableName}`}
      submitText={isNew ? 'Create item' : 'Save changes'}
      commands={
        problem ?? [
          dynamodb.command('PutItem', {
            TableName: table.TableName,
            Item: item!,
            // Otherwise an item with the same key would be replaced without a word.
            ...(isNew && {
              ConditionExpression: 'attribute_not_exists(#key)',
              ExpressionAttributeNames: { '#key': keys[0]! },
            }),
          }),
        ]
      }
      success={`Successfully ${isNew ? 'created' : 'saved'} the item.`}
      returnTo={`${path}/items`}
    >
      {(error) => (
        <SpaceBetween size="m">
          <Toggle
            checked={typed}
            disabled={typed ? plain === undefined : !isObject}
            onChange={({ detail }) => {
              setText(pretty(detail.checked ? item : plain));
              setTyped(detail.checked);
            }}
          >
            View DynamoDB JSON
          </Toggle>
          {typed && isValid && plain === undefined && (
            <Box color="text-body-secondary">
              Plain JSON cannot show this item without loss: it has sets, binary values or very long
              numbers.
            </Box>
          )}
          <FormField label="Attributes" errorText={error} stretch>
            <JsonEditor
              key={String(typed)}
              initialValue={text}
              onChange={setText}
              ariaLabel="Attributes"
            />
          </FormField>
        </SpaceBetween>
      )}
    </dynamodb.Form>
  );
}
