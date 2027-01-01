import { readFile } from 'node:fs/promises';
import { expect } from '@playwright/test';
import { callS3, expectAccessible, putFile, row, test } from './fixtures.ts';

test('uploads, browses, downloads and deletes objects in folders', async ({ page, bucket }) => {
  await page.goto(`/s3/buckets/${bucket}`);
  await expect(page.getByText("You don't have any objects in this bucket.")).toBeVisible();

  await page.getByRole('button', { name: 'Create folder' }).click();
  await page.getByLabel('Folder name').fill('a/b');
  await page.getByRole('button', { name: 'Create folder' }).click();
  await expect(page.getByText('A folder name cannot contain "/".')).toBeVisible();
  await page.getByLabel('Folder name').fill('my docs');
  await page.getByRole('button', { name: 'Create folder' }).click();

  await page.getByRole('link', { name: 'my docs/' }).click();
  await expect(page.getByText("You don't have any objects in this folder.")).toBeVisible();
  await page.getByRole('button', { name: 'Upload' }).click();
  await page
    .locator('input[type=file]:not([webkitdirectory])')
    .first()
    .setInputFiles([
      { name: 'ü &+%?#.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') },
      { name: 'empty.bin', mimeType: '', buffer: Buffer.alloc(0) },
      { name: 'big.bin', mimeType: '', buffer: Buffer.alloc(12 * 1024 * 1024, 1) },
    ]);
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('Successfully uploaded files.')).toBeVisible();
  await expect(row(page, 'big.bin')).toContainText('12.0 MB');
  await expect(row(page, 'empty.bin')).toContainText('0 B');

  await page.getByRole('link', { name: 'ü &+%?#.txt' }).click();
  await expect(page.getByText(`s3://${bucket}/my docs/ü &+%?#.txt`)).toBeVisible();
  const started = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download' }).click();
  const download = await started;
  expect(await readFile(await download.path(), 'utf8')).toBe('hello');

  await page.goto(`/s3/buckets/${bucket}`);
  await page.getByRole('checkbox', { name: 'Select my docs/' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('This cannot be undone.')).toBeVisible();
  await expectAccessible(page);
  await dialog.getByLabel(/To confirm deletion/).fill('permanently delete');
  await dialog.getByRole('button', { name: 'Delete objects' }).click();
  await expect(page.getByText("You don't have any objects in this bucket.")).toBeVisible();
  expect((await callS3('ListObjectsV2', { Bucket: bucket })).Contents ?? []).toEqual([]);
});

test('uploads a whole folder', async ({ page, bucket }, info) => {
  const { mkdir, writeFile } = await import('node:fs/promises');
  const folder = info.outputPath('site');
  await mkdir(`${folder}/css`, { recursive: true });
  await writeFile(`${folder}/index.html`, 'x');
  await writeFile(`${folder}/css/main.css`, 'x');
  await page.goto(`/s3/buckets/${bucket}/upload`);
  await page.locator('input[webkitdirectory]').setInputFiles(folder);
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText('Successfully uploaded files.')).toBeVisible();
  const { Contents = [] } = await callS3('ListObjectsV2', { Bucket: bucket });
  expect(Contents.map(({ Key }) => Key)).toEqual(['site/css/main.css', 'site/index.html']);
});

test('a failed upload is reported and can be retried', async ({ page, bucket }) => {
  await page.goto(`/s3/buckets/${bucket}/upload`);
  await page
    .locator('input[type=file]')
    .first()
    .setInputFiles([{ name: 'a.txt', mimeType: 'text/plain', buffer: Buffer.from('a') }]);
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await expect(page.getByText(/The connection was lost/)).toBeVisible();
  await page.context().setOffline(false);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByText('Successfully uploaded a.txt.')).toBeVisible();
});

test('shows, recovers and permanently deletes versions', async ({ page, bucket }) => {
  await callS3('PutBucketVersioning', {
    Bucket: bucket,
    VersioningConfiguration: { Status: 'Enabled' },
  });
  for (const text of ['one', 'two']) await putFile(bucket, 'file.txt', text);

  await page.goto(`/s3/buckets/${bucket}`);
  await page.getByRole('checkbox', { name: 'Select file.txt' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText(/can be recovered/)).toBeVisible();
  await dialog.getByLabel(/To confirm deletion/).fill('delete');
  await dialog.getByRole('button', { name: 'Delete objects' }).click();
  await expect(page.getByText("You don't have any objects in this bucket.")).toBeVisible();

  await page.getByRole('switch', { name: 'Show versions' }).click();
  await expect(row(page, 'file.txt')).toHaveCount(3);
  await expectAccessible(page);
  await row(page, 'Delete marker').getByRole('checkbox').click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await dialog.getByLabel(/To confirm deletion/).fill('permanently delete');
  await dialog.getByRole('button', { name: 'Delete objects' }).click();
  await expect(row(page, 'file.txt')).toHaveCount(2);

  await page.getByRole('switch', { name: 'Show versions' }).click();
  await expect(row(page, 'file.txt')).toHaveCount(1);
});

test('loads long lists in parts and finds by prefix', async ({ page, bucket }) => {
  test.setTimeout(60_000);
  const names = Array.from({ length: 1050 }, (_, i) => `n${String(i).padStart(4, '0')}`);
  for (let i = 0; i < names.length; i += 50) {
    await Promise.all(names.slice(i, i + 50).map((name) => putFile(bucket, name)));
  }
  await page.addInitScript(() => localStorage.setItem('s3.objects.pageSize', '300'));
  await page.goto(`/s3/buckets/${bucket}`);
  await expect(page.getByText('(1000+)')).toBeVisible();
  await expect(page.getByRole('link', { name: 'n0299' })).toBeVisible();
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByRole('link', { name: 'n0999' })).toBeVisible();
  await page.getByRole('button', { name: 'Next page' }).click();
  await expect(page.getByText('(1050)')).toBeVisible();

  await page.getByPlaceholder('Find objects by prefix').fill('n104');
  await expect(page.getByText('(10)')).toBeVisible();
});

test('edits object tags', async ({ page, bucket }) => {
  await putFile(bucket, 'dir/file.txt');
  await page.goto(`/s3/buckets/${bucket}/object?key=dir%2Ffile.txt`);
  await page.getByRole('button', { name: 'Edit tags' }).click();
  await page.getByRole('button', { name: 'Add tag' }).click();
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Every tag needs a key.')).toBeVisible();
  await page.getByLabel('Key of tag 1').fill('kind');
  await page.getByLabel('Value of tag 1').fill('demo');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText('Successfully edited tags.')).toBeVisible();
  await expect(page.getByText('kind')).toBeVisible();
  await expect(page.getByText('demo')).toBeVisible();
});
