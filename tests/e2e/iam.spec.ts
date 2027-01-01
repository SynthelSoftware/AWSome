import { expect, type Page } from '@playwright/test';
import {
  button,
  callIam,
  choose,
  confirm,
  expectAccessible,
  row,
  tab,
  test,
  writeCode,
} from './fixtures.ts';

const policy = (statement: object) =>
  JSON.stringify({ Version: '2012-10-17', Statement: [statement] });
const readOnly = policy({ Effect: 'Allow', Action: 's3:Get*', Resource: '*' });
const trust = (Service: string) =>
  policy({ Effect: 'Allow', Principal: { Service }, Action: 'sts:AssumeRole' });

/** Saves the form and waits until its page is gone. */
async function save(page: Page) {
  await button(page, 'Save changes').click();
  await expect(button(page, 'Save changes')).toHaveCount(0);
}

test('creates a user, gives it permissions and deletes it', async ({ page, iamName }) => {
  const group = `${iamName}-g`;
  await callIam('CreateGroup', { GroupName: group });

  await page.goto('/iam/users');
  await expect(page.getByRole('button', { name: 'Region: Global' })).toBeVisible();
  await button(page, 'Create user').click();
  await button(page, 'Next').click();
  await expect(page.getByText('Enter a user name.')).toBeVisible();
  await page.getByLabel('User name').fill('not valid');
  await expect(page.getByText(/can contain only letters, numbers/)).toBeVisible();
  await page.getByLabel('User name').fill(iamName);
  await button(page, 'Next').click();
  await page.getByRole('radio', { name: 'Attach policies directly' }).click();
  await page.getByLabel('Find policies by name').fill('AmazonS3ReadOnlyAccess');
  await choose(page, 'AmazonS3ReadOnlyAccess').click();
  // A choice survives going back and a filter that hides it.
  await page.getByRole('button', { name: /Filter by type/ }).click();
  await page.getByRole('option', { name: 'Customer managed' }).click();
  await button(page, 'Previous').click();
  await button(page, 'Next').click();
  await button(page, 'Next').click();
  await expect(page.getByText('AmazonS3ReadOnlyAccess', { exact: true })).toBeVisible();
  await button(page, 'Add tag').click();
  await page.getByLabel('Key of tag 1').fill('team');
  await page.getByLabel('Value of tag 1').fill('web');
  await button(page, 'View CLI commands').click();
  await expect(page.getByText(/aws iam create-user/)).toContainText(`--user-name ${iamName}`);
  await button(page, 'Create user').click();
  await expect(page.getByText(`Successfully created user "${iamName}".`)).toBeVisible();
  await expect(page.getByText(`arn:aws:iam::000000000000:user/${iamName}`)).toBeVisible();

  await expect(row(page, 'AmazonS3ReadOnlyAccess')).toContainText('AWS managed');

  await button(page, 'Create inline policy').click();
  await page.getByLabel('Policy name').fill('own');
  await writeCode(page, 'Policy JSON', policy({ Effect: 'Allow', Action: 'GetObject' }));
  await expect(page.getByText(/"GetObject" is not an action/)).toBeVisible();
  await expect(page.getByText(/needs either Resource or NotResource/)).toBeVisible();
  await writeCode(page, 'Policy JSON', readOnly);
  await button(page, 'Create policy').click();
  await expect(page.getByRole('link', { name: 'own' })).toBeVisible();

  await tab(page, 'Groups');
  await button(page, 'Add to groups').click();
  await choose(page, group).click();
  await button(page, 'Add to groups').click();
  await confirm(page, 'Add to groups');
  await expect(row(page, group)).toBeVisible();

  await tab(page, 'Tags');
  await button(page, 'Edit tags').click();
  await button(page, 'Save changes').click();
  await expect(page.getByText('Nothing has changed.')).toBeVisible();
  await page.getByLabel('Key of tag 1').fill('Team');
  await button(page, 'Save changes').click();
  await expect(page.getByText('Successfully edited tags.')).toBeVisible();
  expect((await callIam('GetUser', { UserName: iamName })).User.Tags).toEqual([
    { Key: 'Team', Value: 'web' },
  ]);

  await button(page, 'Delete').click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(`Remove user ${iamName} from group ${group}`)).toBeVisible();
  await expect(dialog.getByText(/Detach policy AmazonS3ReadOnlyAccess/)).toBeVisible();
  await expect(dialog.getByText(/Delete inline policy own/)).toBeVisible();
  await expectAccessible(page);
  await expect(dialog.getByRole('button', { name: 'Delete user' })).toBeDisabled();
  await dialog.getByLabel(/To confirm deletion/).fill(iamName);
  await confirm(page, 'Delete user');
  await expect(page.getByText(`Successfully deleted user "${iamName}".`)).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Users');
});

test('a deletion that stops halfway can be finished', async ({ page, iamName }) => {
  await callIam('CreateUser', { UserName: iamName });
  await callIam('PutUserPolicy', {
    UserName: iamName,
    PolicyName: 'own',
    PolicyDocument: readOnly,
  });
  await page.goto(`/iam/users/${iamName}`);
  await page.route('**/api/iam/DeleteUser', (route) => route.abort());
  await button(page, 'Delete').first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await dialog.getByLabel(/To confirm deletion/).fill(iamName);
  await confirm(page, 'Delete user');
  await expect(dialog.getByText('Not everything was deleted')).toBeVisible();
  await expect(dialog.getByRole('listitem')).toHaveText([`Delete user ${iamName}`]);
  await page.unroute('**/api/iam/DeleteUser');
  await confirm(page, 'Delete user');
  await expect(page.getByText(`Successfully deleted user "${iamName}".`)).toBeVisible();
});

test('a user can join a group while being created, and a failure can be retried', async ({
  page,
  iamName,
}) => {
  await callIam('CreateGroup', { GroupName: iamName });
  await page.goto('/iam/create-user');
  await page.getByLabel('User name').fill(iamName);
  await button(page, 'Next').click();
  await choose(page, iamName).click();
  await button(page, 'Next').click();
  await expectAccessible(page);
  await page.route('**/api/iam/AddUserToGroup', (route) => route.abort());
  await button(page, 'Create user').click();
  await expect(page.getByText('Trying again continues where it stopped.')).toBeVisible();
  await page.unroute('**/api/iam/AddUserToGroup');
  // Creating the user again would fail, because it exists.
  await button(page, 'Create user').click();
  await expect(page.getByText(`Successfully created user "${iamName}".`)).toBeVisible();
  const { Groups = [] } = await callIam('ListGroupsForUser', { UserName: iamName });
  expect(Groups.map(({ GroupName }) => GroupName)).toEqual([iamName]);
});

test('shows a secret access key only once', async ({ page, iamName }) => {
  await callIam('CreateUser', { UserName: iamName });
  await page.goto(`/iam/users/${iamName}?tab=security`);
  await button(page, 'Create access key').click();
  await confirm(page, 'Create access key');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This is the only time')).toBeVisible();
  const secret = (await dialog.getByText(/^[\w/+=]{40}$/).textContent())!;
  await expectAccessible(page);
  await confirm(page, 'Done');
  await expect(page.getByText(secret)).toHaveCount(0);

  const { AccessKeyMetadata = [] } = await callIam('ListAccessKeys', { UserName: iamName });
  const id = AccessKeyMetadata[0]!.AccessKeyId;
  await expect(row(page, id)).toContainText('Never');
  await choose(page, id).click();
  await expect(button(page, 'Delete').last()).toBeDisabled();
  await button(page, 'Deactivate').click();
  await confirm(page, 'Deactivate');
  await expect(row(page, id)).toContainText('Inactive');
  await button(page, 'Delete').last().click();
  await confirm(page, 'Delete');
  await expect(row(page, id)).toHaveCount(0);
});

test('manages a group and its members', async ({ page, iamName }) => {
  for (const suffix of ['a', 'b']) {
    await callIam('CreateUser', { UserName: `${iamName}-${suffix}` });
  }
  await page.goto('/iam/create-group');
  await page.getByLabel('Group name').fill(iamName);
  await button(page, 'Create group').click();
  await button(page, 'Add users').click();
  await page.getByLabel('Find users by name').fill(iamName);
  await choose(page, `${iamName}-a`).click();
  await choose(page, `${iamName}-b`).click();
  await button(page, 'Add users').click();
  await confirm(page, 'Add users');
  await expect(row(page, iamName)).toHaveCount(2);
  await choose(page, `${iamName}-a`).click();
  await button(page, 'Remove').click();
  await confirm(page, 'Remove');
  await expect(row(page, iamName)).toHaveCount(1);

  await button(page, 'Rename').click();
  await page.getByLabel('Group name').fill(`${iamName}-new`);
  await button(page, 'Save changes').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${iamName}-new`);

  // Several at once.
  await page.goto('/iam/users');
  await page.getByLabel('Find users by name').fill(iamName);
  await choose(page, `${iamName}-a`).click();
  await choose(page, `${iamName}-b`).click();
  await button(page, 'Delete').click();
  await page.getByLabel(/To confirm deletion/).fill('delete');
  await confirm(page, 'Delete users');
  await expect(page.getByText('Successfully deleted 2 users.')).toBeVisible();
});

test('creates a role and edits who can use it', async ({ page, iamName }) => {
  await page.goto('/iam/create-role');
  await page.getByRole('radio', { name: 'AWS account' }).click();
  await button(page, 'Next').click();
  await expect(page.getByText('Enter a 12-digit account ID.')).toBeVisible();
  await page.getByRole('radio', { name: 'AWS service' }).click();
  await button(page, 'Next').click();
  await page.getByLabel('Find policies by name').fill('AmazonS3ReadOnlyAccess');
  await choose(page, 'AmazonS3ReadOnlyAccess').click();
  await button(page, 'Next').click();
  await button(page, 'Create role').click();
  await expect(page.getByText('Enter a role name.')).toBeVisible();
  await page.getByLabel('Role name').fill(iamName);
  await button(page, 'Create role').click();
  await expect(row(page, 'AmazonS3ReadOnlyAccess')).toBeVisible();
  await tab(page, 'Trust relationships');
  await expect(page.getByText(/ec2\.amazonaws\.com/)).toBeVisible();

  await button(page, 'Edit trust policy').click();
  await writeCode(page, 'Trust policy JSON', readOnly);
  await expect(page.getByText(/Principal is missing/)).toBeVisible();
  await writeCode(page, 'Trust policy JSON', trust('lambda.amazonaws.com'));
  await save(page);
  await expect(page.getByText(/lambda\.amazonaws\.com/)).toBeVisible();

  await button(page, 'Edit').click();
  await page.getByLabel('Description').fill('For tests');
  await page.getByLabel(/Maximum session duration/).fill('60');
  await button(page, 'Save changes').click();
  await expect(page.getByText('The session duration must be at least 1 hour.')).toBeVisible();
  await page.getByLabel(/Maximum session duration/).fill('7200');
  await button(page, 'Save changes').click();
  await expect(page.getByText('7200 seconds')).toBeVisible();
  await expect(page.getByText('For tests')).toBeVisible();
});

test('creates a policy and manages its versions', async ({ page, iamName }) => {
  await page.goto('/iam/create-policy');
  await page.getByLabel('Policy name').fill(iamName);
  await writeCode(page, 'Policy JSON', readOnly);
  await button(page, 'Create policy').click();
  await page.getByLabel('Find policies by name').fill(iamName);
  await page.getByRole('link', { name: iamName }).click();
  // The ARN in the address holds a slash, which must survive a reload.
  await expect(page.getByText(/"s3:Get\*"/)).toBeVisible();
  await page.reload();
  await expect(page.getByText(/"s3:Get\*"/)).toBeVisible();

  const PolicyArn = `arn:aws:iam::000000000000:policy/${iamName}`;
  await button(page, 'Edit').click();
  await writeCode(page, 'Policy JSON', readOnly.replace('Get*', 'List*'));
  await save(page);
  // The form shows the same text until it closes.
  await expect(page.getByText('Successfully edited policy.')).toBeVisible();
  await expect(button(page, 'Save changes')).toBeHidden();
  await expect(page.getByText(/"s3:List\*"/)).toBeVisible();

  await tab(page, 'Policy versions');
  await expect(row(page, 'v2 \\(default\\)')).toBeVisible();
  await choose(page, 'v1').click();
  await button(page, 'Set as default').click();
  await confirm(page, 'Set as default');
  await expect(row(page, 'v1 \\(default\\)')).toBeVisible();

  for (let i = 0; i < 3; i++) {
    await callIam('CreatePolicyVersion', {
      PolicyArn,
      PolicyDocument: readOnly,
      SetAsDefault: false,
    });
  }
  await page.goto(`/iam/policies/${encodeURIComponent(PolicyArn)}/edit`);
  await expect(page.getByText(/Saving deletes version v2/)).toBeVisible();
  await button(page, 'Save changes').click();
  await expect(page.getByText('Successfully edited policy.')).toBeVisible();
  const { Versions = [] } = await callIam('ListPolicyVersions', { PolicyArn });
  expect(Versions.map(({ VersionId }) => VersionId).sort()).toEqual(['v1', 'v3', 'v4', 'v5', 'v6']);
});

test('AWS managed policies are read-only', async ({ page }) => {
  await page.goto('/iam/policies');
  await page.getByRole('button', { name: /Filter by type/ }).click();
  await page.getByRole('option', { name: 'AWS managed' }).click();
  await page.getByLabel('Find policies by name').fill('AmazonS3ReadOnlyAccess');
  await choose(page, 'AmazonS3ReadOnlyAccess').click();
  await expect(button(page, 'Delete')).toBeDisabled();
  await page.getByRole('link', { name: 'AmazonS3ReadOnlyAccess', exact: true }).click();
  await expect(page.getByText('Edited', { exact: true })).toBeVisible();
  await expect(button(page, 'Edit')).toHaveCount(0);
  await expect(button(page, 'Delete')).toHaveCount(0);
});

const pagesToCheck = {
  lists: ['users', 'groups', 'roles', 'policies'],
  'create pages': ['create-user', 'create-group', 'create-role', 'create-policy'],
  'user pages': [
    'users/NAME',
    'users/NAME?tab=groups',
    'users/NAME?tab=security',
    'users/NAME?tab=tags',
    'users/NAME/attach-policies',
    'users/NAME/inline-policy',
  ],
  'role, group and policy pages': [
    'roles/NAME?tab=trust',
    'roles/NAME/trust',
    'roles/NAME/edit',
    'groups/NAME',
    'policies/ARN',
    'policies/ARN?tab=versions',
    'policies/ARN/edit',
  ],
};
for (const colorScheme of ['light', 'dark'] as const) {
  for (const [group, paths] of Object.entries(pagesToCheck)) {
    test(`IAM ${group} are accessible in ${colorScheme} mode`, async ({ page, iamName }) => {
      // Visits many pages.
      test.slow();
      await callIam('CreateUser', { UserName: iamName, Tags: [{ Key: 'a', Value: 'b' }] });
      await callIam('CreateAccessKey', { UserName: iamName });
      await callIam('CreateGroup', { GroupName: iamName });
      await callIam('CreateRole', {
        RoleName: iamName,
        AssumeRolePolicyDocument: trust('ec2.amazonaws.com'),
      });
      await callIam('CreatePolicy', { PolicyName: iamName, PolicyDocument: readOnly });
      await page.emulateMedia({ colorScheme });
      for (const path of paths) {
        const arn = encodeURIComponent(`arn:aws:iam::000000000000:policy/${iamName}`);
        await page.goto(`/iam/${path.replace('NAME', iamName).replace('ARN', arn)}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectAccessible(page);
      }
    });
  }
}
