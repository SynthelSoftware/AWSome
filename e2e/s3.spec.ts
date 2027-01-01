import { expect, type Page } from '@playwright/test';
import { button, callS3, expectAccessible, putFile, row, test } from './fixtures.ts';

async function findBucket(page: Page, name: string) {
  await page.getByLabel('Find buckets by name').fill(name);
}

test('creates, finds and deletes a bucket', async ({ page, bucketName }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Region: us-east-1' }).click();
  await page.getByRole('menuitemcheckbox', { name: /Ireland/ }).click();
  await page.getByRole('link', { name: 'S3', exact: true }).first().click();
  await page.getByRole('button', { name: 'Create bucket' }).click();
  await page.getByLabel('Bucket name').fill(bucketName);
  await page.getByRole('button', { name: 'Create bucket' }).click();

  await expect(page.getByText(`Successfully created bucket "${bucketName}".`)).toBeVisible();
  await findBucket(page, bucketName);
  await expect(row(page, bucketName)).toContainText('Europe (Ireland) eu-west-1');

  // Deleting must use the bucket's region, not the selected one.
  await page.getByRole('button', { name: 'Region: eu-west-1' }).click();
  await page.getByRole('menuitemcheckbox', { name: /Virginia/ }).click();
  await row(page, bucketName).getByRole('radio').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();

  const confirm = page.getByRole('button', { name: 'Delete bucket' });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/To confirm deletion/).fill(`${bucketName}x`);
  await expect(confirm).toBeDisabled();
  await page.getByLabel(/To confirm deletion/).fill(bucketName);
  await confirm.click();

  await expect(page.getByText(`Successfully deleted bucket "${bucketName}".`)).toBeVisible();
  await findBucket(page, bucketName);
  await expect(page.getByText('No matches')).toBeVisible();
});

test('refuses bad and already owned names', async ({ page, bucket }) => {
  await page.goto('/s3/create-bucket');
  const name = page.getByLabel('Bucket name');
  const submit = page.getByRole('button', { name: 'Create bucket' });

  await submit.click();
  await expect(page.getByText('must be at least 3 characters')).toBeVisible();
  await expect(name).toBeFocused();
  await name.fill('Bad_Name');
  await expect(page.getByText('can contain only lowercase')).toBeVisible();
  await expectAccessible(page);

  await name.fill(bucket);
  await submit.click();
  await expect(page.getByText('You already own a bucket with this name.')).toBeVisible();
});

test('empties a bucket with old versions, then deletes it', async ({ page, bucket }) => {
  await callS3('PutBucketVersioning', {
    Bucket: bucket,
    VersioningConfiguration: { Status: 'Enabled' },
  });
  for (const text of ['one', 'two']) await putFile(bucket, 'file.txt', text);

  await page.goto(`/s3/buckets/${bucket}/delete`);
  await page.getByLabel(/To confirm deletion/).fill(bucket);
  await page.getByRole('button', { name: 'Delete bucket' }).click();
  await expect(page.getByText('BucketNotEmpty')).toBeVisible();
  await expect(page.getByText(/Request ID: \w+/)).toBeVisible();
  await expectAccessible(page);

  await page.getByRole('button', { name: 'Empty bucket' }).click();
  await expect(page.getByRole('button', { name: 'Empty', exact: true })).toBeDisabled();
  await page.getByLabel(/To confirm deletion/).fill('permanently delete');
  await page.getByRole('button', { name: 'Empty', exact: true }).click();
  await expect(page.getByText(`Successfully emptied bucket "${bucket}".`)).toBeVisible();

  await page.goto(`/s3/buckets/${bucket}/delete`);
  await page.getByLabel(/To confirm deletion/).fill(bucket);
  await page.getByRole('button', { name: 'Delete bucket' }).click();
  await expect(page.getByText(`Successfully deleted bucket "${bucket}".`)).toBeVisible();
});

test('creates a bucket with versioning and tags', async ({ page, bucketName }) => {
  await page.goto('/s3/create-bucket');
  await page.getByLabel('Bucket name').fill(bucketName);
  await page.getByRole('radio', { name: 'Enable' }).click();
  await page.getByRole('button', { name: 'Add tag' }).click();
  await page.getByLabel('Key of tag 1').fill('team');
  await page.getByLabel('Value of tag 1').fill('web');
  await page.getByRole('button', { name: 'View CLI command' }).click();
  await expect(page.getByText(/aws s3api create-bucket/)).toContainText(`--bucket ${bucketName}`);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Create bucket' }).click();
  await expect(page.getByText(`Successfully created bucket "${bucketName}".`)).toBeVisible();
  expect((await callS3('GetBucketVersioning', { Bucket: bucketName })).Status).toBe('Enabled');
  expect((await callS3('GetBucketTagging', { Bucket: bucketName })).TagSet).toEqual([
    { Key: 'team', Value: 'web' },
  ]);
});

test('asks for a name once and shows it at the top', async ({ browser }) => {
  const context = await browser.newContext({ storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/');
  const dialog = page.getByRole('dialog', { name: 'Welcome to AWSome' });
  await dialog.getByLabel('What is your name?').fill('Asha');
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('button', { name: 'Account menu of Asha' })).toContainText('Asha');
  await page.goto('/settings');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveTitle('AWSome');
  await button(page, 'Edit name').click();
  await page.getByLabel('Name', { exact: true }).fill('Ravi');
  await expectAccessible(page);
  await button(page, 'Save name').click();
  await expect(page.getByRole('button', { name: 'Account menu of Ravi' })).toBeVisible();
  await context.close();
});

// The answers are stand-ins: a real update would change this very folder.
test('shows the progress and the result of an update', async ({ page }) => {
  let answer: object = { state: 'idle', notes: [] };
  await page.route('**/api/system/update', (route) => {
    if (route.request().method() === 'POST') {
      answer = { state: 'running', step: 'Building AWSome', notes: [] };
    }
    return route.fulfill({ json: answer });
  });
  let updates: object[] = [];
  await page.route('**/api/system/updates', (route) => route.fulfill({ json: updates }));
  await page.goto('/');
  await page.getByRole('button', { name: 'Account menu of Tester', exact: true }).click();
  await expect(
    page.getByText('No sign-in required.').filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Settings' })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: /Update/ })).toHaveCount(0);

  updates = [
    { name: 'AWSome', details: '3 changes' },
    { name: 'Floci', details: '2.8.0 to 2.9.0' },
  ];
  await page.reload();
  await button(page, 'Account menu of Tester, update available').click();
  const item = page.getByRole('menuitem', { name: /^Update/ });
  await expect(item).toContainText('AWSome: 3 changes, Floci: 2.8.0 to 2.9.0');
  await expectAccessible(page);
  await item.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Save your work first.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Update', exact: true }).click();
  await expect(dialog.getByText('Building AWSome')).toBeVisible();
  await expectAccessible(page);

  answer = {
    state: 'failed',
    notes: ['AWSome was updated.'],
    problem: 'No Docker.',
    restarting: true,
  };
  await expect(dialog.getByText('Restarting AWSome')).toBeVisible();
  answer = { state: 'idle', notes: [] };
  await expect(dialog.getByRole('button', { name: 'Reload page' })).toBeVisible();
  await expect(dialog.getByText('AWSome was updated.')).toBeVisible();
  await expect(dialog.getByText('No Docker.')).toBeVisible();
});

test('remembers favorites, recent services and table preferences', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add S3 to favorites' }).click();
  await page.goto('/s3/buckets');
  await page.getByRole('button', { name: 'Preferences' }).click();
  await page.getByRole('radio', { name: '50 buckets' }).click();
  await page.getByRole('button', { name: 'Confirm' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Preferences' }).click();
  await expect(page.getByRole('radio', { name: '50 buckets' })).toBeChecked();

  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Remove S3 from favorites' })).toBeVisible();
  // Recently visited, favorites and all services each link to it.
  await expect(page.getByRole('main').getByRole('link', { name: 'S3', exact: true })).toHaveCount(
    3,
  );
});

const pagesToCheck = {
  'general pages': ['/', '/settings', '/s3/buckets'],
  'bucket tabs': ['', '?tab=properties', '?tab=permissions', '?tab=management'],
  'object pages': [
    '/object?key=file.txt',
    '/object-tags?key=file.txt',
    '/upload',
    '/create-folder',
  ],
  'bucket settings': ['/versioning', '/tags', '/encryption', '/public-access'],
  'JSON settings': ['/policy', '/cors', '/lifecycle', '/create-lifecycle-rule'],
  'destructive pages': ['/delete', '/empty'],
};
for (const colorScheme of ['light', 'dark'] as const) {
  for (const [group, paths] of Object.entries(pagesToCheck)) {
    test(`${group} are accessible in ${colorScheme} mode`, async ({ page, bucket }) => {
      // Visits many pages.
      test.slow();
      await putFile(bucket, 'file.txt');
      await callS3('PutBucketCors', {
        Bucket: bucket,
        CORSConfiguration: { CORSRules: [{ AllowedMethods: ['GET'], AllowedOrigins: ['*'] }] },
      });
      await page.emulateMedia({ colorScheme });
      for (const path of paths) {
        await page.goto(group === 'general pages' ? path : `/s3/buckets/${bucket}${path}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectAccessible(page);
      }
    });
  }
}

test('shows what is wrong when the emulator is offline', async ({ page }) => {
  await page.goto('http://localhost:3101/s3/buckets');
  await expect(page.getByText('Cannot reach the emulator at http://127.0.0.1:1')).toBeVisible();
  await expect(page.getByText('Buckets could not be loaded')).toBeVisible();
  await expect(page.getByText("You don't have any buckets.")).toBeHidden();
});

test('a missing bucket is reported, not offered for deletion', async ({ page, bucketName }) => {
  await page.goto(`/s3/buckets/${bucketName}/delete`);
  await expect(page.getByText('This bucket does not exist')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Delete bucket' })).toBeHidden();
});
