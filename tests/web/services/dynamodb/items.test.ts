import type { Table } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  brief,
  fromPlainItem,
  toPlain,
  toRequest,
  type Search,
} from '../../../../apps/web/src/services/dynamodb/items.ts';

const table = {
  TableName: 'orders',
  KeySchema: [
    { AttributeName: 'id', KeyType: 'HASH' },
    { AttributeName: 'at', KeyType: 'RANGE' },
  ],
  AttributeDefinitions: [
    { AttributeName: 'id', AttributeType: 'S' },
    { AttributeName: 'at', AttributeType: 'N' },
    { AttributeName: 'city', AttributeType: 'S' },
  ],
  GlobalSecondaryIndexes: [
    { IndexName: 'by-city', KeySchema: [{ AttributeName: 'city', KeyType: 'HASH' }] },
  ],
} as unknown as Table;
const search: Search = {
  mode: 'scan',
  index: '',
  partition: '',
  sortCondition: '=',
  sort: '',
  sortEnd: '',
  descending: false,
  filters: [],
};

test('a scan without filters has no expressions', () => {
  expect(toRequest(table, search)).toEqual({
    operation: 'Scan',
    input: { TableName: 'orders', Limit: 50 },
  });
});

test('a query uses the types of the keys, and names and values stay out of the text', () => {
  const evil = ') OR attribute_exists(x';
  const request = toRequest(table, {
    ...search,
    mode: 'query',
    partition: evil,
    sortCondition: 'between',
    sort: '1',
    sortEnd: '9',
    descending: true,
    filters: [
      { name: 'id', type: 'S', condition: 'begins_with', value: 'a' },
      { name: 'open', type: 'BOOL', condition: '=', value: 'True' },
      { name: 'gone', type: 'S', condition: 'not_exists', value: '' },
    ],
  });
  expect(request).toEqual({
    operation: 'Query',
    input: {
      TableName: 'orders',
      KeyConditionExpression: '#n0 = :v0 AND #n1 BETWEEN :v1 AND :v2',
      FilterExpression: 'begins_with(#n0, :v3) AND #n2 = :v4 AND attribute_not_exists(#n3)',
      ExpressionAttributeNames: { '#n0': 'id', '#n1': 'at', '#n2': 'open', '#n3': 'gone' },
      ExpressionAttributeValues: {
        ':v0': { S: evil },
        ':v1': { N: '1' },
        ':v2': { N: '9' },
        ':v3': { S: 'a' },
        ':v4': { BOOL: true },
      },
      ScanIndexForward: false,
      Limit: 50,
    },
  });
});

test('says what a search still needs', () => {
  expect(toRequest(table, { ...search, mode: 'query', index: 'by-city' })).toContain('key city');
  const filter = { name: 'open', type: 'BOOL', condition: '=', value: 'yes' } as const;
  expect(toRequest(table, { ...search, filters: [filter] })).toContain('true or false');
});

test('plain JSON comes back unchanged, and is refused when it would lose something', () => {
  const plain = { a: 'x', b: 1.5, c: true, d: null, e: [1, { f: 'y' }] };
  expect(toPlain({ M: fromPlainItem(plain) })).toEqual(plain);
  for (const value of [{ SS: ['a'] }, { B: 'AA==' }, { N: '12345678901234567890' }]) {
    expect(toPlain({ L: [value] })).toBeUndefined();
  }
  expect(brief({ NS: ['1', '2'] })).toBe('["1","2"]');
  expect(brief({ M: fromPlainItem({ a: 1 }) })).toBe('{"a":1}');
});
