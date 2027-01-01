import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import {
  regionHeader,
  type IamInput,
  type IamOperation,
  type IamOutputs,
  type S3Input,
  type S3Operation,
  type S3Outputs,
} from '@awsome/shared';
import { expect, test as base, type Page } from '@playwright/test';

const api = 'http://localhost:3100';

type Output<Name extends S3Operation> = Name extends keyof S3Outputs ? S3Outputs[Name] : object;

export async function callS3<Name extends S3Operation>(
  operation: Name,
  input: S3Input<Name>,
  region = 'us-east-1',
): Promise<Output<Name>> {
  const response = await fetch(`${api}/api/s3/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: region },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Output<Name>;
}

export async function callIam<Name extends IamOperation>(operation: Name, input: IamInput<Name>) {
  const response = await fetch(`${api}/api/iam/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: 'us-east-1' },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Name extends keyof IamOutputs ? IamOutputs[Name] : object;
}

/** Deletes every user, group, role and policy whose name begins with the test's own name. */
async function removeIam(prefix: string) {
  const mine = (name: string) => name.startsWith(prefix);
  const { Users = [] } = await callIam('ListUsers', {});
  for (const { UserName } of Users.filter((user) => mine(user.UserName))) {
    const keys = await callIam('ListAccessKeys', { UserName });
    for (const { AccessKeyId } of keys.AccessKeyMetadata ?? []) {
      await callIam('DeleteAccessKey', { UserName, AccessKeyId });
    }
    const groups = await callIam('ListGroupsForUser', { UserName });
    for (const { GroupName } of groups.Groups ?? []) {
      await callIam('RemoveUserFromGroup', { GroupName, UserName });
    }
    await removePolicies('User', { UserName });
    await callIam('DeleteUser', { UserName });
  }
  const { Groups = [] } = await callIam('ListGroups', {});
  for (const { GroupName } of Groups.filter((group) => mine(group.GroupName))) {
    await removePolicies('Group', { GroupName });
    await callIam('DeleteGroup', { GroupName });
  }
  const { Roles = [] } = await callIam('ListRoles', {});
  for (const { RoleName } of Roles.filter((role) => mine(role.RoleName))) {
    await removePolicies('Role', { RoleName });
    await callIam('DeleteRole', { RoleName });
  }
  const { Policies = [] } = await callIam('ListPolicies', { Scope: 'Local' });
  for (const { Arn: PolicyArn } of Policies.filter((policy) => mine(policy.PolicyName))) {
    const { Versions = [] } = await callIam('ListPolicyVersions', { PolicyArn });
    for (const { VersionId, IsDefaultVersion } of Versions) {
      if (!IsDefaultVersion) await callIam('DeletePolicyVersion', { PolicyArn, VersionId });
    }
    await callIam('DeletePolicy', { PolicyArn });
  }
}

async function removePolicies(kind: 'User' | 'Group' | 'Role', who: object) {
  const attached = await callIam(`ListAttached${kind}Policies`, who as never);
  for (const { PolicyArn } of attached.AttachedPolicies ?? []) {
    await callIam(`Detach${kind}Policy`, { ...who, PolicyArn } as never);
  }
  const inline = await callIam(`List${kind}Policies`, who as never);
  for (const PolicyName of inline.PolicyNames ?? []) {
    await callIam(`Delete${kind}Policy`, { ...who, PolicyName } as never);
  }
}

export async function putFile(bucket: string, key: string, text = 'x') {
  const query = new URLSearchParams({ region: 'us-east-1', bucket, key });
  const response = await fetch(`${api}/api/s3/objects/upload?${query}`, {
    method: 'POST',
    headers: { origin: api, 'content-type': 'text/plain' },
    body: text,
  });
  expect(response.status).toBe(200);
}

async function removeBucket(Bucket: string, region: string) {
  for (;;) {
    const { Versions = [], DeleteMarkers = [] } = await callS3(
      'ListObjectVersions',
      { Bucket },
      region,
    );
    const Objects = [...Versions, ...DeleteMarkers].map(({ Key, VersionId }) => ({
      Key: Key!,
      ...(VersionId && { VersionId }),
    }));
    if (!Objects.length) break;
    await callS3('DeleteObjects', { Bucket, Delete: { Objects: Objects.slice(0, 1000) } }, region);
  }
  await callS3('DeleteBucket', { Bucket }, region);
}

/** Names are unique for each test. What was made under them is removed even when the test fails. */
export const test = base.extend<{ bucketName: string; bucket: string; iamName: string }>({
  // eslint-disable-next-line no-empty-pattern
  iamName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID().slice(0, 8)}`;
    await use(name);
    await removeIam(name);
  },
  // eslint-disable-next-line no-empty-pattern
  bucketName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID()}`;
    await use(name);
    const { Buckets = [] } = await callS3('ListBuckets', { Prefix: name });
    for (const { Name, BucketRegion } of Buckets) await removeBucket(Name!, BucketRegion!);
  },
  /** The same, already created in us-east-1. */
  bucket: async ({ bucketName }, use) => {
    await callS3('CreateBucket', { Bucket: bucketName });
    await use(bucketName);
  },
});

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id}: ${String(target)} ${failureSummary}`),
  );
  expect(problems).toEqual([]);
}

export const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });

/** Replaces the text of a JSON editor. */
export async function writeJson(page: Page, label: string, text: string) {
  const editor = page.getByLabel(label);
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  // Pasting avoids the editor adding closing brackets while it is typed.
  await editor.evaluate((element, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);
}
