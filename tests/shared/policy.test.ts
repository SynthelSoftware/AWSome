import { expect, test } from 'vitest';
import { policyProblems } from '../../packages/shared/src/policy.ts';

const policy = (statement: object | object[], more = {}) =>
  JSON.stringify({ Version: '2012-10-17', Statement: statement, ...more });
const read = { Effect: 'Allow', Action: 's3:Get*', Resource: 'arn:aws:s3:::b/*' };
const assume = {
  Effect: 'Allow',
  Principal: { Service: 'ec2.amazonaws.com' },
  Action: 'sts:AssumeRole',
};

test('accepts valid policies', () => {
  expect(policyProblems(policy(read), 'identity')).toEqual([]);
  expect(
    policyProblems(
      policy([
        { ...read, Sid: 'One', Action: ['s3:GetObject', '*'], Condition: { Bool: {} } },
        { Effect: 'Deny', NotAction: 'iam:*', NotResource: '*' },
      ]),
      'identity',
    ),
  ).toEqual([]);
  expect(policyProblems(policy(assume), 'trust')).toEqual([]);
  expect(policyProblems(policy({ ...assume, Principal: '*' }), 'trust')).toEqual([]);
});

test.each([
  ['{', 'not valid JSON'],
  ['[]', 'JSON object'],
  ['{"Version":"2012-10-17"}', 'at least one Statement'],
  [policy([]), 'at least one Statement'],
  [policy(read, { Version: '2020-01-01' }), 'Version must be'],
  [policy(read, { Extra: 1 }), '"Extra" is not'],
  [policy([read, 'x' as never]), 'Statement 2: must be an object'],
  [policy({ ...read, Effect: 'allow' }), 'Effect must be'],
  [policy({ ...read, Actions: 'x' }), '"Actions" is not'],
  [policy({ ...read, Action: 'GetObject' }), '"GetObject" is not an action'],
  [policy({ ...read, Action: [] }), 'Action must be a string'],
  [policy({ ...read, NotAction: '*' }), 'either Action or NotAction'],
  [policy({ ...read, Resource: 'b' }), '"b" is not a resource'],
  [policy({ ...read, Sid: 'a b' }), 'only letters and numbers'],
  [
    policy([
      { ...read, Sid: 'A' },
      { ...read, Sid: 'A' },
    ]),
    'more than once',
  ],
  [policy({ ...read, Principal: '*' }), 'Principal is not allowed'],
])('explains what is wrong in %s', (text, problem) => {
  expect(policyProblems(text, 'identity').join('\n')).toContain(problem);
});

test.each([
  [policy({ ...assume, Resource: '*' }), 'Resource is not allowed'],
  [policy({ Effect: 'Allow', Action: 'sts:AssumeRole' }), 'Principal is missing'],
  [policy({ ...assume, Principal: { Robot: 'x' } }), 'Principal must be'],
  [policy({ ...assume, Principal: {} }), 'Principal must be'],
])('explains what is wrong in trust policy %s', (text, problem) => {
  expect(policyProblems(text, 'trust').join('\n')).toContain(problem);
});
