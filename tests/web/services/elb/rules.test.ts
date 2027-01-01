import { elbInputs } from '@awsome/shared';
import { expect, test } from 'vitest';
import {
  conditionFields,
  describeAction,
  describeCondition,
  toCondition,
} from '../../../../apps/web/src/services/elb/rules.ts';

test('every kind of condition passes the shared checks and reads well', () => {
  const text = conditionFields.map(({ value, hint }) => {
    const condition = toCondition({ field: value, key: 'x-app', values: hint });
    const { error } = elbInputs.CreateRule.safeParse({
      ListenerArn: 'arn:aws:elasticloadbalancing:us-east-1:000000000000:listener/app/a/b/c',
      Priority: 1,
      Conditions: [condition],
      Actions: [
        {
          Type: 'fixed-response',
          FixedResponseConfig: { StatusCode: '200', ContentType: 'text/plain', MessageBody: '' },
        },
      ],
    });
    expect(error?.issues ?? []).toEqual([]);
    return describeCondition(condition);
  });
  expect(text).toEqual([
    'Path is /api/*',
    'Host header is *.example.com',
    'HTTP request method is GET or HEAD',
    'HTTP header x-app is *Mobile*',
    'Query string is x-app=beta',
  ]);
});

test('describes actions', () => {
  const TargetGroupArn = 'arn:aws:elasticloadbalancing:us-east-1:000000000000:targetgroup/web/0123';
  expect(describeAction({ Type: 'forward', TargetGroupArn })).toBe('Forward to web');
  expect(
    describeAction({
      Type: 'redirect',
      RedirectConfig: {
        Protocol: 'HTTPS',
        Host: '#{host}',
        Port: '443',
        Path: '/#{path}',
        Query: '#{query}',
        StatusCode: 'HTTP_301',
      },
    }),
  ).toBe('Redirect to HTTPS://#{host}:443/#{path}?#{query} (HTTP 301)');
});
