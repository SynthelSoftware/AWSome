import type { AttributeValue, DynamoItem, DynamodbInput, KeyElement, Table } from '@awsome/shared';

export type KeyType = 'S' | 'N' | 'B';
export const keyTypes = { S: 'String', N: 'Number', B: 'Binary' } as const;
export const typeOf = ({ AttributeDefinitions }: Table, name: string): KeyType =>
  AttributeDefinitions.find(({ AttributeName }) => AttributeName === name)?.AttributeType ?? 'S';
export const keyNames = (schema: KeyElement[]) => ({
  partition: schema.find(({ KeyType }) => KeyType === 'HASH')!.AttributeName,
  sort: schema.find(({ KeyType }) => KeyType === 'RANGE')?.AttributeName,
});

export const sortConditions = {
  '=': 'Equal to',
  '<=': 'Less than or equal to',
  '<': 'Less than',
  '>=': 'Greater than or equal to',
  '>': 'Greater than',
  between: 'Between',
  begins_with: 'Begins with',
} as const;
export const filterConditions = {
  '=': 'Equal to',
  '<>': 'Not equal to',
  '<=': 'Less than or equal to',
  '<': 'Less than',
  '>=': 'Greater than or equal to',
  '>': 'Greater than',
  exists: 'Exists',
  not_exists: 'Not exists',
  contains: 'Contains',
  begins_with: 'Begins with',
} as const;
export interface Filter {
  name: string;
  type: 'S' | 'N' | 'BOOL';
  condition: keyof typeof filterConditions;
  value: string;
}
export interface Search {
  mode: 'scan' | 'query';
  index: string;
  partition: string;
  sortCondition: keyof typeof sortConditions;
  sort: string;
  sortEnd: string;
  descending: boolean;
  filters: Filter[];
}

/** The request for a search, or what is missing. Names and values never become expression text. */
export function toRequest(table: Table, search: Search) {
  const names: Record<string, string> = {};
  const values: Record<string, AttributeValue> = {};
  const name = (attribute: string) => {
    const known = Object.keys(names).find((key) => names[key] === attribute);
    const key = known ?? `#n${Object.keys(names).length}`;
    names[key] = attribute;
    return key;
  };
  const value = (type: Filter['type'] | KeyType, text: string) => {
    const key = `:v${Object.keys(values).length}`;
    values[key] = (
      type === 'BOOL' ? { BOOL: text.toLowerCase() === 'true' } : { [type]: text }
    ) as AttributeValue;
    return key;
  };
  const compare = (field: string, condition: string, operand: string) =>
    /^[a-z]/.test(condition)
      ? `${condition}(${field}, ${operand})`
      : `${field} ${condition} ${operand}`;

  const index = [
    ...(table.GlobalSecondaryIndexes ?? []),
    ...(table.LocalSecondaryIndexes ?? []),
  ].find(({ IndexName }) => IndexName === search.index);
  const keys = keyNames((index ?? table).KeySchema);
  let condition = '';
  if (search.mode === 'query') {
    if (!search.partition) return `Enter a value for the partition key ${keys.partition}.`;
    condition = compare(
      name(keys.partition),
      '=',
      value(typeOf(table, keys.partition), search.partition),
    );
    if (keys.sort && search.sort) {
      const type = typeOf(table, keys.sort);
      const field = name(keys.sort);
      if (search.sortCondition === 'between') {
        if (!search.sortEnd) return `Enter the end of the range for ${keys.sort}.`;
        condition += ` AND ${field} BETWEEN ${value(type, search.sort)} AND ${value(type, search.sortEnd)}`;
      } else condition += ` AND ${compare(field, search.sortCondition, value(type, search.sort))}`;
    }
  }
  const filters = [];
  for (const { name: attribute, type, condition: how, value: text } of search.filters) {
    if (!attribute) return 'Enter the attribute name of every filter.';
    if (how === 'exists' || how === 'not_exists') {
      filters.push(`attribute_${how}(${name(attribute)})`);
    } else {
      if (!text) return `Enter a value for the filter on ${attribute}.`;
      if (type === 'BOOL' && !/^(true|false)$/i.test(text)) {
        return `The filter on ${attribute} must be true or false.`;
      }
      filters.push(compare(name(attribute), how, value(type, text)));
    }
  }
  const request = {
    TableName: table.TableName,
    ...(search.index && { IndexName: search.index }),
    ...(filters.length && { FilterExpression: filters.join(' AND ') }),
    ...(Object.keys(names).length && { ExpressionAttributeNames: names }),
    ...(Object.keys(values).length && { ExpressionAttributeValues: values }),
    Limit: 50,
  };
  return search.mode === 'scan'
    ? { operation: 'Scan' as const, input: request satisfies DynamodbInput<'Scan'> }
    : {
        operation: 'Query' as const,
        input: {
          ...request,
          KeyConditionExpression: condition,
          ScanIndexForward: !search.descending,
        } satisfies DynamodbInput<'Query'>,
      };
}

export const keyOfItem = (table: Table, item: DynamoItem): DynamoItem =>
  Object.fromEntries(
    table.KeySchema.map(({ AttributeName }) => [AttributeName, item[AttributeName]!]),
  );

/** Plain JSON, or undefined when that would lose something, such as a set or a long number. */
export function toPlain(value: AttributeValue): unknown {
  if ('S' in value) return value.S;
  if ('BOOL' in value) return value.BOOL;
  if ('NULL' in value) return null;
  if ('N' in value) return String(Number(value.N)) === value.N ? Number(value.N) : undefined;
  if ('L' in value) {
    const list = value.L.map(toPlain);
    return list.includes(undefined) ? undefined : list;
  }
  if ('M' in value) {
    const entries = Object.entries(value.M).map(([key, inner]) => [key, toPlain(inner)] as const);
    return entries.some(([, inner]) => inner === undefined)
      ? undefined
      : Object.fromEntries(entries);
  }
  return undefined;
}
export function fromPlain(value: unknown): AttributeValue {
  if (typeof value === 'string') return { S: value };
  if (typeof value === 'number') return { N: String(value) };
  if (typeof value === 'boolean') return { BOOL: value };
  if (Array.isArray(value)) return { L: value.map(fromPlain) };
  if (typeof value === 'object' && value !== null) return { M: fromPlainItem(value) };
  return { NULL: true };
}
export const fromPlainItem = (item: object): DynamoItem =>
  Object.fromEntries(Object.entries(item).map(([key, value]) => [key, fromPlain(value)]));

/** One value on one line, for the table of results. */
export function brief(value: AttributeValue | undefined): string {
  if (!value) return '';
  const [inner] = Object.values(value) as [unknown];
  if ('NULL' in value) return 'null';
  if (typeof inner !== 'object') return String(inner);
  const plain = toPlain(value);
  return JSON.stringify(plain === undefined ? inner : plain);
}
