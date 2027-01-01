import { request } from 'node:http';
import { strToU8, zipSync } from 'fflate';
import { expect, type Page } from '@playwright/test';
import {
  button,
  call,
  confirmDeletion,
  expectAccessible,
  menu,
  pick,
  row,
  tab,
  test,
  writeCode,
} from './fixtures.ts';

const click = (page: Page, name: string) => button(page, name).click();

async function createFunction(page: Page, name: string) {
  await page.goto('/lambda/functions');
  await click(page, 'Create function');
  await page.getByLabel('Function name').fill(name);
  await click(page, 'Create function');
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('creates, edits and deletes a function', async ({ page, functionName }) => {
  test.slow();
  await page.goto('/lambda/create-function');
  await click(page, 'Create function');
  await expect(page.getByText('Enter a name for the function.')).toBeVisible();
  await createFunction(page, functionName);
  await expect(page.getByLabel('Code of index.mjs')).toContainText('Hello from AWSome!');

  await writeCode(page, 'Code of index.mjs', 'export const handler = async () => "second";\n');
  await expect(page.getByText(/changes that are not deployed/)).toBeVisible();
  await page.getByLabel('New file').fill('lib/data.json');
  await click(page, 'Add');
  await expect(page.getByLabel('Code of lib/data.json')).toBeVisible();
  await click(page, 'Deploy');
  await expect(page.getByText(`Successfully updated the function ${functionName}.`)).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Code of index.mjs')).toContainText('"second"');
  await pick(page, /^File/, 'lib/data.json');
  await expect(page.getByLabel('Code of lib/data.json')).toBeVisible();

  await menu(page, 'Actions', 'Edit general configuration');
  await page.getByLabel('Memory (MB)').fill('64');
  await click(page, 'Save changes');
  await expect(page.getByText('The memory must be between 128 and 10,240 MB.')).toBeVisible();
  await page.getByLabel('Memory (MB)').fill('512');
  await page.getByLabel('Timeout (seconds)').fill('90');
  await click(page, 'Save changes');
  await expect(page.getByText('512 MB').first()).toBeVisible();
  await expect(page.getByText('1 min 30 sec')).toBeVisible();

  await menu(page, 'Actions', 'Edit environment variables');
  await click(page, 'Add environment variable');
  await page.getByLabel('Key 1').fill('STAGE');
  await page.getByLabel('Value 1').fill('test');
  await click(page, 'Save changes');
  await expect(row(page, 'STAGE')).toContainText('test');

  await menu(page, 'Actions', 'Delete function');
  await confirmDeletion(page, functionName, 'function');
  await expect(row(page, functionName)).toHaveCount(0);
});

test('takes code from a .zip file for compiled runtimes', async ({ page, functionName }) => {
  await page.goto('/lambda/create-function');
  await page.getByLabel('Function name').fill(functionName);
  await pick(page, /^Runtime/, 'Java 25');
  await click(page, 'Create function');
  await expect(page.getByText('Enter a handler.')).toBeVisible();
  const upload = (name: string, content: Uint8Array) =>
    page
      .locator('input[type=file]')
      .setInputFiles({ name, mimeType: 'application/zip', buffer: Buffer.from(content) });
  await upload('bad.zip', strToU8('not a zip'));
  await expect(page.getByText('This is not a .zip file that can be read.')).toBeVisible();
  await upload('good.zip', zipSync({ 'App.class': Uint8Array.of(0, 1, 2) }));
  await page.getByLabel('Handler').fill('App::handle');
  await click(page, 'Create function');
  await expect(page.getByText('This file is not text, or too large to edit here.')).toBeVisible();
});

// Downloads the runtime image, so it runs only where that was agreed to.
test('runs a function and shows its log', async ({ page, functionName }) => {
  test.skip(!process.env.CI && !process.env.AWSOME_LAMBDA_IMAGES, 'Needs a large download.');
  test.setTimeout(300_000);
  await createFunction(page, functionName);
  await tab(page, 'Test');
  await writeCode(page, 'Event JSON', '{"order":');
  await expect(page.getByText('The event must be valid JSON.')).toBeVisible();
  await writeCode(page, 'Event JSON', '{"order": 42}');
  await click(page, 'Test');
  await expect(page.getByText('Executing function: succeeded')).toBeVisible({ timeout: 240_000 });
  await expect(page.getByText('"statusCode": 200')).toBeVisible();
  await tab(page, 'Monitor');
  await page.getByRole('link', { name: `/aws/lambda/${functionName}` }).click();
  await click(page, 'Search log group');
  await expect(row(page, 'Received').first()).toContainText('42');
});

/** With the name of the API in the Host header, so the test needs no name server. */
const get = (address: string) =>
  new Promise<string>((resolve, reject) => {
    const { host, pathname } = new URL(address);
    const options = { host: 'localhost', port: 4566, path: pathname, headers: { host } };
    request(options, (response) => {
      let text = `${response.statusCode} `;
      response.setEncoding('utf8').on('data', (part: string) => (text += part));
      response.on('end', () => resolve(text));
    })
      .on('error', reject)
      .end();
  });

test('REST and HTTP APIs answer with a function', async ({ page, functionName }) => {
  test.skip(!process.env.CI && !process.env.AWSOME_LAMBDA_IMAGES, 'Needs a large download.');
  test.setTimeout(300_000);
  await createFunction(page, functionName);

  await page.goto('/apigateway/create-api');
  await page.getByLabel('API name').fill(`${functionName}-http`);
  await page.getByText('Add an integration and a route now').click();
  await pick(page, /^Lambda function/, functionName);
  await page.getByLabel('Resource path').fill('/hello');
  await click(page, 'Create');
  await page.getByRole('link', { name: `${functionName}-http`, exact: true }).click();
  await expect(row(page, 'ANY /hello')).toContainText(`Lambda: ${functionName}`);
  await tab(page, 'Stages');
  const first = await row(page, 'default').getByRole('link').getAttribute('href');
  const answers = (address: string) =>
    expect.poll(() => get(address), { timeout: 90_000 }).toMatch(/^200 .*Hello from AWSome/);
  await answers(`${first}hello`);

  await page.goto('/apigateway/create-api');
  await page.getByRole('radio', { name: 'REST API' }).check();
  await page.getByLabel('API name').fill(`${functionName}-rest`);
  await click(page, 'Create API');
  await click(page, 'Create method');
  await pick(page, /^Lambda function/, functionName);
  await click(page, 'Create method');
  await expect(row(page, 'GET')).toContainText(`Lambda: ${functionName}`);
  await button(page, 'Deploy API').first().click();
  await page.getByLabel('Stage name').fill('dev');
  await click(page, 'Deploy');
  await answers((await row(page, 'dev').getByRole('link').getAttribute('href'))!);
});

test('creates a log group and searches it', async ({ page, functionName }) => {
  await page.goto('/cloudwatch/log-groups');
  await click(page, 'Create log group');
  await page.getByLabel('Log group name').fill(`${functionName}/app`);
  await pick(page, /^Retention setting/, '7 days');
  await click(page, 'Create');
  await expect(row(page, `${functionName}/app`)).toContainText('7 days');
  await page.getByRole('link', { name: `${functionName}/app` }).click();
  await click(page, 'Create log stream');
  await page.getByLabel('Log stream name').fill('one');
  await click(page, 'Create');
  await page.getByRole('link', { name: 'one', exact: true }).click();
  await expect(page.getByText('No log events')).toBeVisible();
  await page.goBack();
  await menu(page, 'Actions', 'Edit retention setting');
  await pick(page, /^Expire events after/, 'Never expire');
  await click(page, 'Save changes');
  await expect(page.getByText('Never expire')).toBeVisible();
});

test('creates, edits and deletes an alarm', async ({ page, functionName }) => {
  await call('cloudwatch', 'PutMetricAlarm', {
    AlarmName: `${functionName}-a`,
    AlarmDescription: 'before',
    Namespace: functionName,
    MetricName: 'Orders',
    Statistic: 'Sum',
    Period: 300,
    EvaluationPeriods: 3,
    DatapointsToAlarm: 2,
    Threshold: 10,
    ComparisonOperator: 'GreaterThanThreshold',
    TreatMissingData: 'notBreaching',
  });
  await page.goto(`/cloudwatch/alarms/${functionName}-a`);
  await expect(
    page.getByText('Orders greater than 10 for 2 datapoints within 15 minutes'),
  ).toBeVisible();
  await menu(page, 'Actions', 'Edit');
  await page.getByLabel('Threshold value').fill('20');
  await click(page, 'Update alarm');
  await expect(
    page.getByText('Orders greater than 20 for 2 datapoints within 15 minutes'),
  ).toBeVisible();
  await expect(
    page.getByText('Treat missing data as good (not breaching threshold)'),
  ).toBeVisible();
  await menu(page, 'Actions', 'Delete alarm');
  await confirmDeletion(page, `${functionName}-a`, 'alarm');
  await expect(row(page, `${functionName}-a`)).toHaveCount(0);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`Lambda and CloudWatch are accessible in ${colorScheme} mode`, async ({
    page,
    functionName,
  }) => {
    // Visits many pages.
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme });
    await createFunction(page, functionName);
    await call('logs', 'CreateLogGroup', { logGroupName: functionName });
    await call('cloudwatch', 'PutMetricAlarm', {
      AlarmName: functionName,
      Namespace: functionName,
      MetricName: 'Orders',
      Statistic: 'Sum',
      Period: 60,
      EvaluationPeriods: 1,
      DatapointsToAlarm: 1,
      Threshold: 1,
      ComparisonOperator: 'GreaterThanThreshold',
      TreatMissingData: 'missing',
    });
    const fn = `lambda/functions/${functionName}`;
    for (const path of [
      'lambda/functions',
      'lambda/create-function',
      fn,
      `${fn}?tab=test`,
      `${fn}?tab=configuration`,
      `${fn}?tab=triggers`,
      `${fn}/edit`,
      `${fn}/environment`,
      `${fn}/add-trigger`,
      'cloudwatch/alarms',
      'cloudwatch/create-alarm',
      `cloudwatch/alarms/${functionName}`,
      'cloudwatch/metrics',
      'cloudwatch/log-groups',
      'cloudwatch/create-log-group',
      `cloudwatch/log-groups/${functionName}`,
      `cloudwatch/log-groups/${functionName}/events`,
    ]) {
      await page.goto(`/${path}`);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectAccessible(page);
    }
  });
}
