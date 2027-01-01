import { dynamodbInputs, type DynamodbOutputs, type DynamoItem } from '@awsome/shared';
import { expect, test } from 'vitest';
import { testClient, uniqueName, useCleanup } from '../testClient.ts';

const { ok, refusal } = testClient<DynamodbOutputs>()('dynamodb', dynamodbInputs);
const cleanup = useCleanup();

async function makeTable() {
  const TableName = uniqueName();
  await ok('CreateTable', {
    TableName,
    KeySchema: [
      { AttributeName: 'id', KeyType: 'HASH' },
      { AttributeName: 'at', KeyType: 'RANGE' },
    ],
    AttributeDefinitions: [
      { AttributeName: 'id', AttributeType: 'S' },
      { AttributeName: 'at', AttributeType: 'N' },
      { AttributeName: 'city', AttributeType: 'S' },
    ],
    LocalSecondaryIndexes: [
      {
        IndexName: 'by-city',
        KeySchema: [
          { AttributeName: 'id', KeyType: 'HASH' },
          { AttributeName: 'city', KeyType: 'RANGE' },
        ],
        Projection: { ProjectionType: 'KEYS_ONLY' },
      },
    ],
    BillingMode: 'PAY_PER_REQUEST',
    TableClass: 'STANDARD',
    DeletionProtectionEnabled: false,
    Tags: [{ Key: 'team', Value: 'a' }],
  });
  cleanup(() => ok('DeleteTable', { TableName }));
  return TableName;
}
const describe = async (TableName: string) => (await ok('DescribeTable', { TableName })).Table;

test('tables, their settings, indexes and tags', async () => {
  const TableName = await makeTable();
  expect((await ok('ListTables', {})).TableNames).toContain(TableName);
  const table = await describe(TableName);
  expect(table.LocalSecondaryIndexes).toMatchObject([{ IndexName: 'by-city' }]);

  await ok('UpdateTable', {
    TableName,
    BillingMode: 'PROVISIONED',
    ProvisionedThroughput: { ReadCapacityUnits: 3, WriteCapacityUnits: 4 },
  });
  await ok('UpdateTable', { TableName, TableClass: 'STANDARD_INFREQUENT_ACCESS' });
  await ok('UpdateTable', { TableName, DeletionProtectionEnabled: true });
  const edited = await describe(TableName);
  // Left out by Floci, which means the same.
  expect(edited.BillingModeSummary?.BillingMode ?? 'PROVISIONED').toBe('PROVISIONED');
  expect(edited).toMatchObject({
    ProvisionedThroughput: { ReadCapacityUnits: 3, WriteCapacityUnits: 4 },
    TableClassSummary: { TableClass: 'STANDARD_INFREQUENT_ACCESS' },
    DeletionProtectionEnabled: true,
  });
  expect((await refusal('DeleteTable', { TableName })).message).toContain('protect');
  await ok('UpdateTable', { TableName, DeletionProtectionEnabled: false });

  await ok('UpdateTable', {
    TableName,
    AttributeDefinitions: [
      ...table.AttributeDefinitions,
      { AttributeName: 'mail', AttributeType: 'S' },
    ],
    GlobalSecondaryIndexUpdates: [
      {
        Create: {
          IndexName: 'mail-index',
          KeySchema: [{ AttributeName: 'mail', KeyType: 'HASH' }],
          Projection: { ProjectionType: 'ALL' },
          ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
        },
      },
    ],
  });
  const indexes = async () =>
    (await describe(TableName)).GlobalSecondaryIndexes?.map(({ IndexStatus }) => IndexStatus);
  await expect.poll(indexes, { timeout: 10_000 }).toEqual(['ACTIVE']);
  await ok('UpdateTable', {
    TableName,
    GlobalSecondaryIndexUpdates: [{ Delete: { IndexName: 'mail-index' } }],
  });
  await expect.poll(async () => (await indexes()) ?? [], { timeout: 10_000 }).toEqual([]);

  const ttl = (Enabled: boolean) =>
    ok('UpdateTimeToLive', {
      TableName,
      TimeToLiveSpecification: { Enabled, AttributeName: 'until' },
    });
  await ttl(true);
  expect((await ok('DescribeTimeToLive', { TableName })).TimeToLiveDescription).toEqual({
    TimeToLiveStatus: 'ENABLED',
    AttributeName: 'until',
  });
  await ttl(false);
  await ok('UpdateContinuousBackups', {
    TableName,
    PointInTimeRecoverySpecification: { PointInTimeRecoveryEnabled: true },
  });
  const backups = await ok('DescribeContinuousBackups', { TableName });
  expect(
    backups.ContinuousBackupsDescription?.PointInTimeRecoveryDescription?.PointInTimeRecoveryStatus,
  ).toBe('ENABLED');

  await ok('UpdateTable', {
    TableName,
    StreamSpecification: { StreamEnabled: true, StreamViewType: 'NEW_IMAGE' },
  });
  expect((await describe(TableName)).LatestStreamArn).toContain('/stream/');
  await ok('UpdateTable', { TableName, StreamSpecification: { StreamEnabled: false } });

  const ResourceArn = table.TableArn;
  await ok('TagResource', { ResourceArn, Tags: [{ Key: 'stage', Value: 'test' }] });
  await ok('UntagResource', { ResourceArn, TagKeys: ['team'] });
  expect((await ok('ListTagsOfResource', { ResourceArn })).Tags).toEqual([
    { Key: 'stage', Value: 'test' },
  ]);
});

test('items of every type, searches and pages', async () => {
  const TableName = await makeTable();
  const item: DynamoItem = {
    id: { S: 'a' },
    at: { N: '1' },
    long: { N: '12345678901234567890' },
    bytes: { B: 'AAH/' },
    many: { BS: ['AAH/'] },
    flags: { L: [{ BOOL: false }, { NULL: true }, { SS: ['x', 'y'] }, { NS: ['1'] }] },
    deep: { M: { bytes: { B: 'AAH/' } } },
  };
  const create = { TableName, ConditionExpression: 'attribute_not_exists(id)' };
  await ok('PutItem', { ...create, Item: item });
  expect((await refusal('PutItem', { ...create, Item: item })).code).toBe(
    'ConditionalCheckFailedException',
  );
  const Key = { id: item.id!, at: item.at! };
  expect((await ok('GetItem', { TableName, Key, ConsistentRead: true })).Item).toEqual(item);
  const wrong = { ...item, at: { N: 'one' } };
  expect((await refusal('PutItem', { TableName, Item: wrong })).code).toBe('ValidationError');

  for (const at of ['2', '3']) {
    const city = { S: at === '2' ? 'Pune' : 'Oslo' };
    await ok('PutItem', { TableName, Item: { id: { S: 'a' }, at: { N: at }, city } });
  }
  const query = {
    TableName,
    KeyConditionExpression: '#n0 = :v0 AND #n1 > :v1',
    ExpressionAttributeNames: { '#n0': 'id', '#n1': 'at' },
    ExpressionAttributeValues: { ':v0': { S: 'a' }, ':v1': { N: '1' } },
    ScanIndexForward: false,
    Limit: 50,
  };
  const numbers = (items: DynamoItem[] = []) => items.map(({ at }) => at);
  expect(numbers((await ok('Query', query)).Items)).toEqual([{ N: '3' }, { N: '2' }]);
  const byCity = await ok('Scan', {
    TableName,
    IndexName: 'by-city',
    FilterExpression: 'begins_with(#n0, :v0)',
    ExpressionAttributeNames: { '#n0': 'city' },
    ExpressionAttributeValues: { ':v0': { S: 'Pu' } },
    Limit: 50,
  });
  expect(numbers(byCity.Items)).toEqual([{ N: '2' }]);

  const first = await ok('Scan', { TableName, Limit: 2 });
  expect(first.Items).toHaveLength(2);
  const rest = await ok('Scan', {
    TableName,
    Limit: 2,
    ExclusiveStartKey: first.LastEvaluatedKey!,
  });
  expect(rest.Items).toHaveLength(1);
  await ok('DeleteItem', { TableName, Key });
  expect((await ok('GetItem', { TableName, Key, ConsistentRead: true })).Item).toBeUndefined();
});
