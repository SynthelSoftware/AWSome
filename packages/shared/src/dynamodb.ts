import { z } from './zod.ts';
import { tagSet, type Tag } from './tags.ts';

const TableName = z
  .string()
  .min(3, 'The table name must be between 3 and 255 characters.')
  .max(255, 'The table name must be between 3 and 255 characters.')
  .regex(/^[\w.-]+$/, 'The name can contain only letters, numbers and these characters: _ - .');
const IndexName = z
  .string()
  .min(3, 'The index name must be between 3 and 255 characters.')
  .max(255, 'The index name must be between 3 and 255 characters.')
  .regex(/^[\w.-]+$/, 'The name can contain only letters, numbers and these characters: _ - .');
const AttributeName = z
  .string()
  .min(1, 'Enter a name for the key.')
  .max(255, 'The name of a key must be at most 255 characters.');
const KeySchema = z
  .array(z.strictObject({ AttributeName, KeyType: z.enum(['HASH', 'RANGE']) }))
  .min(1)
  .max(2)
  .refine(
    (keys) => new Set(keys.map((key) => key.AttributeName)).size === keys.length,
    'The partition key and the sort key must be different attributes.',
  );
const AttributeDefinitions = z
  .array(z.strictObject({ AttributeName, AttributeType: z.enum(['S', 'N', 'B']) }))
  .min(1);
const units = z.int('Enter the capacity units.').min(1, 'The capacity must be at least 1 unit.');
const ProvisionedThroughput = z.strictObject({
  ReadCapacityUnits: units,
  WriteCapacityUnits: units,
});
const Projection = z.strictObject({ ProjectionType: z.enum(['ALL', 'KEYS_ONLY']) });
const index = { IndexName, KeySchema, Projection };
const billing = z.enum(['PAY_PER_REQUEST', 'PROVISIONED']);
const streams = ['KEYS_ONLY', 'NEW_IMAGE', 'OLD_IMAGE', 'NEW_AND_OLD_IMAGES'] as const;

/** One value as DynamoDB writes it, such as {"S": "text"}. Binary ones travel as Base64. */
export type AttributeValue<Bytes = string> =
  | { S: string }
  | { N: string }
  | { B: Bytes }
  | { BOOL: boolean }
  | { NULL: true }
  | { SS: string[] }
  | { NS: string[] }
  | { BS: Bytes[] }
  | { L: AttributeValue<Bytes>[] }
  | { M: Record<string, AttributeValue<Bytes>> };
export type DynamoItem = Record<string, AttributeValue>;

const number = z.string().regex(/^-?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/, 'This is not a number.');
const binary = z
  .base64('Binary values must be in Base64.')
  .transform((text) => Uint8Array.from(atob(text), (char) => char.charCodeAt(0)));
/** Exactly one type, as DynamoDB requires. The SDK wants bytes instead of Base64. */
const value: z.ZodType<AttributeValue<Uint8Array>, AttributeValue> = z.lazy(() =>
  z.union(
    [
      z.strictObject({ S: z.string() }),
      z.strictObject({ N: number }),
      z.strictObject({ B: binary }),
      z.strictObject({ BOOL: z.boolean() }),
      z.strictObject({ NULL: z.literal(true) }),
      z.strictObject({ SS: z.array(z.string()).min(1) }),
      z.strictObject({ NS: z.array(number).min(1) }),
      z.strictObject({ BS: z.array(binary).min(1) }),
      z.strictObject({ L: z.array(value) }),
      z.strictObject({ M: z.record(z.string(), value) }),
    ],
    'Every value needs its type, such as {"S": "text"} or {"N": "5"}.',
  ),
);
const item = z.record(z.string().min(1).max(255), value);
const expression = {
  ExpressionAttributeNames: z.record(z.string().startsWith('#'), z.string()).optional(),
  ExpressionAttributeValues: z.record(z.string().startsWith(':'), value).optional(),
};
const reading = {
  TableName,
  IndexName: IndexName.optional(),
  FilterExpression: z.string().min(1).max(4096).optional(),
  ...expression,
  Limit: z.int().min(1).max(1000),
  ExclusiveStartKey: item.optional(),
};
const ResourceArn = z.string().startsWith('arn:');

export const dynamodbTags = tagSet(50);
export const dynamodbInputs = {
  ListTables: z.strictObject({ ExclusiveStartTableName: TableName.optional() }),
  DescribeTable: z.strictObject({ TableName }),
  CreateTable: z.strictObject({
    TableName,
    KeySchema,
    AttributeDefinitions,
    LocalSecondaryIndexes: z.array(z.strictObject(index)).min(1).max(5).optional(),
    GlobalSecondaryIndexes: z
      .array(z.strictObject({ ...index, ProvisionedThroughput: ProvisionedThroughput.optional() }))
      .min(1)
      .max(20)
      .optional(),
    BillingMode: billing,
    ProvisionedThroughput: ProvisionedThroughput.optional(),
    TableClass: z.enum(['STANDARD', 'STANDARD_INFREQUENT_ACCESS']),
    DeletionProtectionEnabled: z.boolean(),
    Tags: dynamodbTags.optional(),
  }),
  UpdateTable: z.strictObject({
    TableName,
    AttributeDefinitions: AttributeDefinitions.optional(),
    BillingMode: billing.optional(),
    ProvisionedThroughput: ProvisionedThroughput.optional(),
    TableClass: z.enum(['STANDARD', 'STANDARD_INFREQUENT_ACCESS']).optional(),
    DeletionProtectionEnabled: z.boolean().optional(),
    StreamSpecification: z
      .strictObject({ StreamEnabled: z.boolean(), StreamViewType: z.enum(streams).optional() })
      .optional(),
    GlobalSecondaryIndexUpdates: z
      .array(
        z.union([
          z.strictObject({
            Create: z.strictObject({
              ...index,
              ProvisionedThroughput: ProvisionedThroughput.optional(),
            }),
          }),
          z.strictObject({ Delete: z.strictObject({ IndexName }) }),
        ]),
      )
      .length(1)
      .optional(),
  }),
  DeleteTable: z.strictObject({ TableName }),
  DescribeTimeToLive: z.strictObject({ TableName }),
  UpdateTimeToLive: z.strictObject({
    TableName,
    TimeToLiveSpecification: z.strictObject({ Enabled: z.boolean(), AttributeName }),
  }),
  DescribeContinuousBackups: z.strictObject({ TableName }),
  UpdateContinuousBackups: z.strictObject({
    TableName,
    PointInTimeRecoverySpecification: z.strictObject({ PointInTimeRecoveryEnabled: z.boolean() }),
  }),
  ListTagsOfResource: z.strictObject({ ResourceArn }),
  TagResource: z.strictObject({ ResourceArn, Tags: dynamodbTags }),
  UntagResource: z.strictObject({ ResourceArn, TagKeys: z.array(z.string()).min(1) }),
  Scan: z.strictObject(reading),
  Query: z.strictObject({
    ...reading,
    KeyConditionExpression: z.string().min(1).max(4096),
    ScanIndexForward: z.boolean(),
  }),
  GetItem: z.strictObject({ TableName, Key: item, ConsistentRead: z.literal(true) }),
  PutItem: z.strictObject({
    TableName,
    Item: item,
    ConditionExpression: z.string().min(1).max(4096).optional(),
    ...expression,
  }),
  DeleteItem: z.strictObject({ TableName, Key: item }),
};
export type DynamodbInput<Name extends keyof typeof dynamodbInputs> = z.input<
  (typeof dynamodbInputs)[Name]
>;

export interface KeyElement {
  AttributeName: string;
  KeyType: 'HASH' | 'RANGE';
}
export interface TableIndex {
  IndexName: string;
  KeySchema: KeyElement[];
  Projection?: { ProjectionType?: string; NonKeyAttributes?: string[] };
  IndexStatus?: string;
  ItemCount?: number;
}
export interface Table {
  TableName: string;
  TableArn: string;
  TableStatus: string;
  CreationDateTime?: string;
  KeySchema: KeyElement[];
  AttributeDefinitions: { AttributeName: string; AttributeType: 'S' | 'N' | 'B' }[];
  ItemCount?: number;
  TableSizeBytes?: number;
  BillingModeSummary?: { BillingMode?: z.infer<typeof billing> };
  ProvisionedThroughput?: { ReadCapacityUnits?: number; WriteCapacityUnits?: number };
  GlobalSecondaryIndexes?: TableIndex[];
  LocalSecondaryIndexes?: TableIndex[];
  TableClassSummary?: { TableClass?: 'STANDARD' | 'STANDARD_INFREQUENT_ACCESS' };
  DeletionProtectionEnabled?: boolean;
  StreamSpecification?: { StreamEnabled: boolean; StreamViewType?: (typeof streams)[number] };
  LatestStreamArn?: string;
}
interface ItemPage {
  Items?: DynamoItem[];
  Count?: number;
  ScannedCount?: number;
  LastEvaluatedKey?: DynamoItem;
}
export interface DynamodbOutputs {
  ListTables: { TableNames?: string[]; LastEvaluatedTableName?: string };
  DescribeTable: { Table: Table };
  CreateTable: { TableDescription: Table };
  DescribeTimeToLive: {
    TimeToLiveDescription?: { TimeToLiveStatus?: string; AttributeName?: string };
  };
  DescribeContinuousBackups: {
    ContinuousBackupsDescription?: {
      PointInTimeRecoveryDescription?: { PointInTimeRecoveryStatus?: string };
    };
  };
  ListTagsOfResource: { Tags?: Tag[] };
  Scan: ItemPage;
  Query: ItemPage;
  GetItem: { Item?: DynamoItem };
}
