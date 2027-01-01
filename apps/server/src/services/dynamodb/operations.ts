import { dynamodbInputs } from '@awsome/shared';
import { directOperations } from '../../direct.ts';
import type { Operation } from '../../operation.ts';

const direct = directOperations({
  inputs: dynamodbInputs,
  reads: /^(List|Describe|Scan|Query|Get)/,
  pageField: 'ExclusiveStartKey',
  load: () => import('@aws-sdk/client-dynamodb'),
  client: ({ clients, region }) => clients.dynamodb(region),
});

/** JSON has no bytes, so binary values travel as Base64. */
export function bytesToBase64(value: unknown): unknown {
  if (value instanceof Uint8Array) return Buffer.from(value).toString('base64');
  if (Array.isArray(value)) return value.map(bytesToBase64);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, inner]) => [key, bytesToBase64(inner)]),
  );
}
const withItems = (operation: Operation): Operation => ({
  ...operation,
  run: async (input, context) => bytesToBase64(await operation.run(input, context)) as object,
});

export const dynamodbOperations = {
  ...direct,
  ListTables: { ...direct.ListTables, paginated: true },
  Scan: withItems(direct.Scan),
  Query: withItems(direct.Query),
  GetItem: withItems(direct.GetItem),
};
