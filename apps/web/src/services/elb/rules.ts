import type { ElbAction, ElbCondition, ListenerRule } from '@awsome/shared';

/** What people edit in one row: a kind of condition and its values. */
export interface ConditionRow {
  field: ElbCondition['Field'];
  /** Only for a header or a query string. */
  key: string;
  /** Separated by commas. One match is enough. */
  values: string;
}
export const conditionFields: { value: ElbCondition['Field']; label: string; hint: string }[] = [
  { value: 'path-pattern', label: 'Path', hint: '/api/*' },
  { value: 'host-header', label: 'Host header', hint: '*.example.com' },
  { value: 'http-request-method', label: 'HTTP request method', hint: 'GET, HEAD' },
  { value: 'http-header', label: 'HTTP header', hint: '*Mobile*' },
  { value: 'query-string', label: 'Query string', hint: 'beta' },
];
const split = (text: string) =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

export function toCondition({ field: Field, key, values }: ConditionRow): ElbCondition {
  const Values = split(values);
  switch (Field) {
    case 'path-pattern':
      return { Field, PathPatternConfig: { Values } };
    case 'host-header':
      return { Field, HostHeaderConfig: { Values } };
    case 'http-request-method':
      return { Field, HttpRequestMethodConfig: { Values } };
    case 'http-header':
      return { Field, HttpHeaderConfig: { HttpHeaderName: key, Values } };
    case 'query-string':
      return {
        Field,
        QueryStringConfig: { Values: Values.map((Value) => ({ ...(key && { Key: key }), Value })) },
      };
  }
}

/** "Path is /api/* or /v2/*" */
export function describeCondition(condition: NonNullable<ListenerRule['Conditions']>[number]) {
  const title =
    conditionFields.find(({ value }) => value === condition.Field)?.label ?? condition.Field;
  const any = (values: string[] | undefined) => (values ?? []).join(' or ') || '-';
  if ('PathPatternConfig' in condition)
    return `${title} is ${any(condition.PathPatternConfig.Values)}`;
  if ('HostHeaderConfig' in condition)
    return `${title} is ${any(condition.HostHeaderConfig.Values)}`;
  if ('HttpRequestMethodConfig' in condition) {
    return `${title} is ${any(condition.HttpRequestMethodConfig.Values)}`;
  }
  if ('HttpHeaderConfig' in condition) {
    const { HttpHeaderName, Values } = condition.HttpHeaderConfig;
    return `${title} ${HttpHeaderName} is ${any(Values)}`;
  }
  if ('QueryStringConfig' in condition) {
    const pairs = condition.QueryStringConfig.Values.map(({ Key, Value }) =>
      Key ? `${Key}=${Value}` : Value,
    );
    return `${title} is ${any(pairs)}`;
  }
  return `${title} is ${any('Values' in condition ? condition.Values : undefined)}`;
}

/** An ARN ends in "targetgroup/<name>/<id>" or "app/<name>/<id>". */
export const nameFromArn = (arn: string) => arn.split('/').at(-2) ?? arn;

export function describeAction(action: ElbAction) {
  if (action.Type === 'forward') return `Forward to ${nameFromArn(action.TargetGroupArn)}`;
  if (action.Type === 'redirect') {
    const { Protocol, Host, Port, Path, Query, StatusCode } = action.RedirectConfig;
    const url = `${Protocol}://${Host}:${Port}${Path}${Query && `?${Query}`}`;
    return `Redirect to ${url} (${StatusCode.replace('_', ' ')})`;
  }
  return `Return fixed response ${action.FixedResponseConfig.StatusCode}`;
}
