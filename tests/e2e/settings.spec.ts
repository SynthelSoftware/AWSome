import { expect, type Page } from '@playwright/test';
import { button, callS3, expectAccessible, row, test, writeCode } from './fixtures.ts';

const save = (page: Page) => page.getByRole('button', { name: 'Save changes' }).click();

test('edits versioning, tags and encryption', async ({ page, bucket }) => {
  await page.goto(`/s3/buckets/${bucket}?tab=properties`);
  await expect(page.getByText(`arn:aws:s3:::${bucket}`)).toBeVisible();

  await page.getByRole('button', { name: 'Edit Bucket Versioning' }).click();
  await expect(page.getByRole('radio', { name: 'Suspend' })).toBeDisabled();
  await page.getByRole('radio', { name: 'Enable' }).click();
  await save(page);
  await expect(page.getByText('Successfully edited Bucket Versioning.')).toBeVisible();
  await expect(page.getByText('Enabled', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Edit Tags' }).click();
  await page.getByRole('button', { name: 'Add tag' }).click();
  await page.getByLabel('Key of tag 1').fill('env');
  await save(page);
  await expect(page.getByText('env', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Edit Tags' }).click();
  await page.getByRole('button', { name: 'Remove tag env' }).click();
  await save(page);
  await expect(page.getByText('No tags.')).toBeVisible();

  await page.getByRole('button', { name: 'Edit Default encryption' }).click();
  await page.getByRole('radio', { name: /\(SSE-KMS\)/ }).click();
  await page.getByLabel(/AWS KMS key ARN/).fill('alias/demo');
  await expectAccessible(page);
  await save(page);
  await expect(page.getByText('alias/demo')).toBeVisible();
});

test('edits public access and the bucket policy', async ({ page, bucket }) => {
  const policy = JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: '*',
        Action: 's3:GetObject',
        Resource: `arn:aws:s3:::${bucket}/*`,
      },
    ],
  });
  await page.goto(`/s3/buckets/${bucket}?tab=permissions`);
  await page.getByRole('button', { name: 'Edit Bucket policy' }).click();
  await writeCode(page, 'Bucket policy JSON', '{"Version": ');
  await save(page);
  await expect(page.getByText('The policy must be a JSON object with a Statement.')).toBeVisible();
  await writeCode(page, 'Bucket policy JSON', policy);
  await save(page);
  await expect(page.getByText('AccessDenied')).toBeVisible();
  await page.getByRole('button', { name: 'Cancel' }).click();

  await page.getByRole('button', { name: /^Edit Block public access/ }).click();
  await page.getByRole('checkbox', { name: 'Block all public access' }).click();
  await save(page);
  await expect(page.getByText('Off', { exact: true })).toHaveCount(4);

  await page.getByRole('button', { name: 'Edit Bucket policy' }).click();
  await writeCode(page, 'Bucket policy JSON', policy);
  await page.getByRole('button', { name: 'View CLI command' }).click();
  await expect(page.getByText(/aws s3api put-bucket-policy/)).toBeVisible();
  await save(page);
  await expect(page.getByText(/"Action": "s3:GetObject"/)).toBeVisible();

  await page.getByRole('button', { name: 'Edit Bucket policy' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete bucket policy' }).click();
  await expect(page.getByText('No policy.')).toBeVisible();
});

test('edits CORS rules', async ({ page, bucket }) => {
  await page.goto(`/s3/buckets/${bucket}/cors`);
  await writeCode(page, 'CORS rules JSON', '[{"AllowedMethods":["FETCH"],"AllowedOrigins":["*"]}]');
  await save(page);
  await expect(page.getByText(/Rule 1, AllowedMethods/)).toBeVisible();
  await writeCode(page, 'CORS rules JSON', '[{"AllowedMethods":["GET"],"AllowedOrigins":["*"]}]');
  await save(page);
  await expect(page.getByText(/Successfully edited cross-origin/)).toBeVisible();
  await expect(page).toHaveURL(/tab=permissions/);
  await expect(page.getByRole('button', { name: 'Save changes' })).toHaveCount(0);
  await expect(page.getByText(/"AllowedMethods"/)).toBeVisible();
  expect((await callS3('GetBucketCors', { Bucket: bucket })).CORSRules).toMatchObject([
    { AllowedMethods: ['GET'], AllowedOrigins: ['*'] },
  ]);
});

test('creates lifecycle rules without losing existing ones', async ({ page, bucket }) => {
  await callS3('PutBucketLifecycleConfiguration', {
    Bucket: bucket,
    LifecycleConfiguration: {
      Rules: [
        {
          ID: 'archive',
          Status: 'Enabled',
          Filter: {},
          Transitions: [{ Days: 30, StorageClass: 'GLACIER' }],
        },
      ],
    },
  });
  await page.goto(`/s3/buckets/${bucket}?tab=management`);
  await page.getByRole('button', { name: 'Create lifecycle rule' }).click();
  const create = page.getByRole('button', { name: 'Create rule' });
  await page.getByLabel('Lifecycle rule name').fill('logs');
  await page.getByLabel('Prefix', { exact: true }).fill('logs/');
  await create.click();
  await expect(page.getByText('Choose at least one action for the rule.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Expire current versions of objects' }).click();
  await page.getByLabel('Days after creation').fill('0');
  await expect(page.getByText('Days must be at least 1.')).toBeVisible();
  await page.getByLabel('Days after creation').fill('7');
  await create.click();
  await expect(row(page, 'logs')).toContainText('Expire current versions after 7 days');
  await expect(row(page, 'archive')).toContainText('Move to GLACIER after 30 days');

  await page.getByRole('button', { name: 'Edit as JSON Lifecycle rules' }).click();
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete lifecycle rules' }).click();
  await expect(page.getByText('No lifecycle rules.')).toBeVisible();
});

test('offers every region with its local time', async ({ page }) => {
  await page.clock.install({ time: new Date('2027-01-01T12:00:30Z') });
  await page.goto('/');
  await button(page, 'Region: us-east-1').click();
  const regions = page.getByRole('menuitemcheckbox');
  await expect(regions).toHaveCount(34);
  await expect(regions.filter({ hasText: 'N. Virginia' })).toContainText('us-east-1, 7:00 AM EST');
  await expect(regions.filter({ hasText: 'Mumbai' })).toContainText('ap-south-1, 5:30 PM GMT+5:30');
  await expectAccessible(page);
  await page.clock.runFor(31_000);
  await expect(regions.filter({ hasText: 'N. Virginia' })).toContainText('7:01 AM');
  // The last one must be reachable in the long list.
  await regions.filter({ hasText: 'São Paulo' }).click();
  await expect(button(page, 'Region: sa-east-1')).toBeVisible();
});

test('recovers when a file of a page gets lost', async ({ page }) => {
  const file = '**/assets/cloudwatch-*.js';
  const heading = page.getByRole('heading', { name: 'This page could not be shown' });
  let requests = 0;
  await page.route(file, (route) => (requests++ ? route.continue() : route.abort()));
  await page.goto('/cloudwatch/log-groups');
  await expect(button(page, 'Create log group')).toBeVisible();
  expect(requests).toBeGreaterThan(1);

  // A file that stays away must not reload the page forever.
  await page.unroute(file);
  await page.route('**/assets/Settings-*.js', (route) => route.abort());
  await page.goto('/settings');
  await expect(heading).toBeVisible();
  let loads = 0;
  page.on('load', () => loads++);
  await page.waitForTimeout(2000);
  expect(loads).toBe(0);
  await expect(heading).toBeVisible();
});

test('asks once whether to share usage data, and takes only a tick as a yes', async ({ page }) => {
  const dialog = page.getByRole('dialog', { name: 'Welcome to AWSome' });
  const box = dialog.getByRole('checkbox', { name: 'Share anonymous usage data with Synthel' });
  const home = page.getByRole('heading', { name: 'Console Home' });
  await page.goto('/');
  await expect(home).toBeVisible();
  // The server of these tests runs with DO_NOT_TRACK, and the name is known.
  await expect(dialog).toBeHidden();

  // The server side has its own tests. Here it only answers, and nothing is stored on this computer.
  const answers: boolean[] = [];
  let status = { available: true, enabled: false, decided: false };
  await page.route('**/api/system/telemetry', async (route) => {
    const body = route.request().postDataJSON() as { enabled: boolean } | null;
    if (body) {
      answers.push(body.enabled);
      status = { available: true, enabled: body.enabled, decided: true };
    }
    await route.fulfill({ json: status });
  });
  const ask = async () => {
    status = { available: true, enabled: false, decided: false };
    await page.reload();
    await expect(box).not.toBeChecked();
    await expect(dialog.getByLabel('What is your name?')).toHaveValue('Tester');
  };

  await ask();
  await expectAccessible(page);
  await dialog.getByRole('button', { name: 'Skip' }).click();
  await expect(dialog).toBeHidden();
  await ask();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toBeHidden();
  await ask();
  await box.click();
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toBeHidden();
  await expect.poll(() => answers).toEqual([false, false, true]);

  await page.reload();
  await expect(home).toBeVisible();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('button', { name: 'Account menu of Tester' })).toBeVisible();
});
