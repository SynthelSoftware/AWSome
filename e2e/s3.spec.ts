import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { regionHeader } from '@awsome/shared';
import { expect, test as base, type Page } from '@playwright/test';

const api = 'http://localhost:3100';

async function callS3(operation: string, Bucket: string, region: string) {
  return fetch(`${api}/api/s3/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: region },
    body: JSON.stringify({ Bucket }),
  });
}

/** `bucketName` is unique for each test, and its bucket is removed even when the test fails. */
const test = base.extend<{ bucketName: string }>({
  // eslint-disable-next-line no-empty-pattern
  bucketName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID()}`;
    await use(name);
    for (const region of ['us-east-1', 'eu-west-1']) await callS3('DeleteBucket', name, region);
  },
});

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id}: ${String(target)} ${failureSummary}`),
  );
  expect(problems).toEqual([]);
}

const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });

async function findBucket(page: Page, name: string) {
  await page.getByPlaceholder('Find buckets by name').fill(name);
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

test('refuses bad and already owned names', async ({ page, bucketName }) => {
  await callS3('CreateBucket', bucketName, 'us-east-1');
  await page.goto('/s3/buckets/create');
  const name = page.getByLabel('Bucket name');
  const submit = page.getByRole('button', { name: 'Create bucket' });

  await submit.click();
  await expect(page.getByText('must be at least 3 characters')).toBeVisible();
  await expect(name).toBeFocused();
  await name.fill('Bad_Name');
  await expect(page.getByText('can contain only lowercase')).toBeVisible();
  await expectAccessible(page);

  await name.fill(bucketName);
  await submit.click();
  await expect(page.getByText('You already own a bucket with this name.')).toBeVisible();
});

test('explains why a bucket with objects cannot be deleted', async ({ page, bucketName }) => {
  await callS3('CreateBucket', bucketName, 'us-east-1');
  const s3 = new S3Client({
    region: 'us-east-1',
    endpoint: 'http://localhost:4566',
    forcePathStyle: true,
    credentials: { accessKeyId: 'test', secretAccessKey: 'test' },
  });
  const object = { Bucket: bucketName, Key: 'file.txt' };
  await s3.send(new PutObjectCommand({ ...object, Body: 'x' }));
  try {
    await page.goto(`/s3/buckets/${bucketName}/delete`);
    await page.getByLabel(/To confirm deletion/).fill(bucketName);
    await page.getByRole('button', { name: 'Delete bucket' }).click();
    await expect(page.getByText('BucketNotEmpty')).toBeVisible();
    await expect(page.getByText(/Request ID: \w+/)).toBeVisible();
    await expectAccessible(page);
  } finally {
    await s3.send(new DeleteObjectCommand(object));
  }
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

for (const colorScheme of ['light', 'dark'] as const) {
  test(`pages are accessible in ${colorScheme} mode`, async ({ page, bucketName }) => {
    await callS3('CreateBucket', bucketName, 'us-east-1');
    await page.emulateMedia({ colorScheme });
    const paths = ['/', '/settings', '/s3/buckets', `/s3/buckets/${bucketName}/delete`];
    for (const path of paths) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectAccessible(page);
    }
  });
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
