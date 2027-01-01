import { expect, type Page } from '@playwright/test';
import { callS3, expectAccessible, putFile, row, test } from './fixtures.ts';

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
