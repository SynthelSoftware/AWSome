import { randomUUID } from 'node:crypto';
import {
  regionHeader,
  type ApiErrorBody,
  type IamInput,
  type IamOperation,
  type IamOutputs,
} from '@awsome/shared';
import { afterEach, expect, test } from 'vitest';
import { createApp } from '../../../../apps/server/src/app.ts';
import { loadConfig } from '../../../../apps/server/src/config.ts';

const app = createApp(loadConfig([], process.env)!);
const cleanups: (() => Promise<unknown>)[] = [];

async function call(operation: IamOperation, input: object) {
  const response = await app.request(`/api/iam/${operation}`, {
    method: 'POST',
    body: JSON.stringify(input),
    headers: {
      host: 'localhost:3000',
      origin: 'http://localhost:3000',
      // IAM is global, so any region must give the same answer.
      [regionHeader]: 'eu-west-1',
    },
  });
  return { status: response.status, body: (await response.json()) as unknown };
}
/** Runs an operation that must succeed. */
async function ok<Name extends IamOperation>(name: Name, input: IamInput<Name>) {
  const { status, body } = await call(name, input);
  expect([name, status, body]).toEqual([name, 200, expect.anything()]);
  return body as Name extends keyof IamOutputs ? IamOutputs[Name] : object;
}
const code = async (name: IamOperation, input: object) =>
  ((await call(name, input)).body as ApiErrorBody).error.code;

/** Removes what a test made, newest first, whether or not the test got that far. */
function cleanup<Name extends IamOperation>(name: Name, input: IamInput<Name>) {
  cleanups.push(() => call(name, input));
}
afterEach(async () => {
  for (const run of cleanups.splice(0).reverse()) await run();
});

const unique = () => `awsome-test-${randomUUID()}`;
const policy = (statement: object) =>
  JSON.stringify({ Version: '2012-10-17', Statement: [statement] });
const readOnly = policy({ Effect: 'Allow', Action: 's3:Get*', Resource: '*' });
const trust = (Service: string) =>
  policy({ Effect: 'Allow', Principal: { Service }, Action: 'sts:AssumeRole' });

async function createPolicy() {
  const { Policy } = await ok('CreatePolicy', { PolicyName: unique(), PolicyDocument: readOnly });
  cleanup('DeletePolicy', { PolicyArn: Policy.Arn });
  return Policy;
}
async function createUser() {
  const UserName = unique();
  await ok('CreateUser', { UserName, Tags: [{ Key: 'team', Value: 'web' }] });
  cleanup('DeleteUser', { UserName });
  return UserName;
}

test('creates, lists, tags and deletes users', async () => {
  const UserName = await createUser();
  await createUser();
  expect((await ok('GetUser', { UserName })).User).toMatchObject({
    UserName,
    Arn: `arn:aws:iam::000000000000:user/${UserName}`,
    Tags: [{ Key: 'team', Value: 'web' }],
  });

  const names: string[] = [];
  let Marker: string | undefined;
  do {
    const page = await ok('ListUsers', { MaxItems: 1, ...(Marker && { Marker }) });
    expect(page.Users).toHaveLength(1);
    names.push(...page.Users!.map((user) => user.UserName));
    Marker = page.IsTruncated ? page.Marker : undefined;
  } while (Marker);
  expect(names).toContain(UserName);
  expect(new Set(names).size).toBe(names.length);

  await ok('TagUser', { UserName, Tags: [{ Key: 'env', Value: '' }] });
  await ok('UntagUser', { UserName, TagKeys: ['team'] });
  expect((await ok('GetUser', { UserName })).User.Tags).toEqual([{ Key: 'env', Value: '' }]);

  expect(await code('CreateUser', { UserName })).toBe('EntityAlreadyExists');
  await ok('DeleteUser', { UserName });
  expect(await code('GetUser', { UserName })).toBe('NoSuchEntity');
});

test('manages access keys', async () => {
  const UserName = await createUser();
  const { AccessKey } = await ok('CreateAccessKey', { UserName });
  const { AccessKeyId } = AccessKey;
  cleanup('DeleteAccessKey', { UserName, AccessKeyId });
  expect(AccessKey.SecretAccessKey.length).toBeGreaterThan(20);

  const keys = async () => (await ok('ListAccessKeys', { UserName })).AccessKeyMetadata;
  expect(await keys()).toMatchObject([{ AccessKeyId, Status: 'Active' }]);
  // The secret is given only once.
  expect(JSON.stringify(await keys())).not.toContain(AccessKey.SecretAccessKey);
  await ok('GetAccessKeyLastUsed', { AccessKeyId });
  await ok('UpdateAccessKey', { UserName, AccessKeyId, Status: 'Inactive' });
  expect(await keys()).toMatchObject([{ AccessKeyId, Status: 'Inactive' }]);

  const second = (await ok('CreateAccessKey', { UserName })).AccessKey.AccessKeyId;
  cleanup('DeleteAccessKey', { UserName, AccessKeyId: second });
  expect(await code('CreateAccessKey', { UserName })).toBe('LimitExceeded');
  await ok('DeleteAccessKey', { UserName, AccessKeyId });
  expect(await keys()).toHaveLength(1);
});

test('manages groups and their members', async () => {
  const UserName = await createUser();
  let GroupName = unique();
  await ok('CreateGroup', { GroupName });
  const NewGroupName = `${GroupName}-new`;
  await ok('UpdateGroup', { GroupName, NewGroupName });
  GroupName = NewGroupName;
  cleanup('DeleteGroup', { GroupName });
  expect((await ok('ListGroups', {})).Groups).toContainEqual(
    expect.objectContaining({ GroupName }),
  );

  await ok('AddUserToGroup', { GroupName, UserName });
  cleanup('RemoveUserFromGroup', { GroupName, UserName });
  expect((await ok('GetGroup', { GroupName })).Users).toMatchObject([{ UserName }]);
  expect((await ok('ListGroupsForUser', { UserName })).Groups).toMatchObject([{ GroupName }]);
  expect(await code('DeleteGroup', { GroupName })).toBe('DeleteConflict');
  await ok('RemoveUserFromGroup', { GroupName, UserName });
  await ok('DeleteGroup', { GroupName });
});

test('manages roles and who can use them', async () => {
  const RoleName = unique();
  await ok('CreateRole', {
    RoleName,
    AssumeRolePolicyDocument: trust('ec2.amazonaws.com'),
    Description: 'before',
    MaxSessionDuration: 3600,
    Tags: [{ Key: 'a', Value: '1' }],
  });
  cleanup('DeleteRole', { RoleName });
  expect((await ok('ListRoles', {})).Roles).toContainEqual(expect.objectContaining({ RoleName }));

  await ok('UpdateRole', { RoleName, Description: 'after', MaxSessionDuration: 7200 });
  await ok('UpdateAssumeRolePolicy', {
    RoleName,
    PolicyDocument: trust('lambda.amazonaws.com'),
  });
  await ok('TagRole', { RoleName, Tags: [{ Key: 'b', Value: '2' }] });
  await ok('UntagRole', { RoleName, TagKeys: ['a'] });
  const { Role } = await ok('GetRole', { RoleName });
  expect(Role).toMatchObject({
    Description: 'after',
    MaxSessionDuration: 7200,
    Tags: [{ Key: 'b', Value: '2' }],
  });
  expect(Role.AssumeRolePolicyDocument).toContain('lambda.amazonaws.com');
});

test('manages policies and their versions', async () => {
  const { Arn: PolicyArn } = await createPolicy();
  const PolicyDocument = policy({ Effect: 'Deny', Action: '*', Resource: '*' });
  await ok('CreatePolicyVersion', { PolicyArn, PolicyDocument, SetAsDefault: true });
  expect((await ok('GetPolicy', { PolicyArn })).Policy.DefaultVersionId).toBe('v2');
  const version = await ok('GetPolicyVersion', { PolicyArn, VersionId: 'v2' });
  expect(JSON.parse(version.PolicyVersion.Document!)).toEqual(JSON.parse(PolicyDocument));

  expect(await code('DeletePolicyVersion', { PolicyArn, VersionId: 'v2' })).toBe('DeleteConflict');
  await ok('SetDefaultPolicyVersion', { PolicyArn, VersionId: 'v1' });
  await ok('DeletePolicyVersion', { PolicyArn, VersionId: 'v2' });
  expect((await ok('ListPolicyVersions', { PolicyArn })).Versions).toMatchObject([
    { VersionId: 'v1', IsDefaultVersion: true },
  ]);

  await ok('TagPolicy', { PolicyArn, Tags: [{ Key: 'a', Value: '1' }] });
  expect((await ok('GetPolicy', { PolicyArn })).Policy.Tags).toEqual([{ Key: 'a', Value: '1' }]);
  await ok('UntagPolicy', { PolicyArn, TagKeys: ['a'] });
  expect((await ok('GetPolicy', { PolicyArn })).Policy.Tags ?? []).toEqual([]);
});

test('offers the AWS managed policies with their documents', async () => {
  const names: string[] = [];
  let Marker: string | undefined;
  do {
    const page = await ok('ListPolicies', { Scope: 'AWS', ...(Marker && { Marker }) });
    names.push(...(page.Policies ?? []).map(({ PolicyName }) => PolicyName));
    Marker = page.IsTruncated ? page.Marker : undefined;
  } while (Marker);
  expect(names.length).toBeGreaterThan(1000);
  expect(names).toContain('ReadOnlyAccess');

  const PolicyArn = 'arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess';
  const { Policy } = await ok('GetPolicy', { PolicyArn });
  const { PolicyVersion } = await ok('GetPolicyVersion', {
    PolicyArn,
    VersionId: Policy.DefaultVersionId,
  });
  expect(PolicyVersion.Document).toContain('s3:Get*');
});

test('attaches and inlines policies for users, groups and roles', async () => {
  const { Arn: PolicyArn, PolicyName } = await createPolicy();
  const UserName = await createUser();
  const GroupName = unique();
  const RoleName = unique();
  await ok('CreateGroup', { GroupName });
  cleanup('DeleteGroup', { GroupName });
  await ok('CreateRole', { RoleName, AssumeRolePolicyDocument: trust('ec2.amazonaws.com') });
  cleanup('DeleteRole', { RoleName });

  const kinds = [
    ['User', { UserName }],
    ['Group', { GroupName }],
    ['Role', { RoleName }],
  ] as const;
  for (const [kind, who] of kinds) {
    await ok(`Attach${kind}Policy`, { ...who, PolicyArn } as never);
    cleanup(`Detach${kind}Policy`, { ...who, PolicyArn } as never);
    const attached = await ok(`ListAttached${kind}Policies`, who as never);
    expect(attached.AttachedPolicies).toEqual([{ PolicyName, PolicyArn }]);

    const inline = { ...who, PolicyName: 'inline' };
    await ok(`Put${kind}Policy`, { ...inline, PolicyDocument: readOnly } as never);
    cleanup(`Delete${kind}Policy`, inline as never);
    expect((await ok(`List${kind}Policies`, who as never)).PolicyNames).toEqual(['inline']);
    const saved = await ok(`Get${kind}Policy`, inline as never);
    expect(JSON.parse(saved.PolicyDocument)).toEqual(JSON.parse(readOnly));
  }
  expect(await ok('ListEntitiesForPolicy', { PolicyArn })).toMatchObject({
    PolicyUsers: [{ UserName }],
    PolicyGroups: [{ GroupName }],
    PolicyRoles: [{ RoleName }],
  });
  expect(await code('DeletePolicy', { PolicyArn })).toBe('DeleteConflict');
  expect(await code('DeleteUser', { UserName })).toBe('DeleteConflict');

  for (const [kind, who] of kinds) {
    await ok(`Detach${kind}Policy`, { ...who, PolicyArn } as never);
    await ok(`Delete${kind}Policy`, { ...who, PolicyName: 'inline' } as never);
  }
  await ok('DeletePolicy', { PolicyArn });
});

test('a missing console password can be recognised', async () => {
  const UserName = await createUser();
  expect(await code('GetLoginProfile', { UserName })).toBe('NoSuchEntity');
  expect(await code('DeleteLoginProfile', { UserName })).toBe('NoSuchEntity');
});
