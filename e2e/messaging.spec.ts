import { expect, type Page } from '@playwright/test';
import {
  button,
  call,
  confirm,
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
const arnOf = (service: string, name: string) =>
  `arn:aws:${service}:us-east-1:000000000000:${name}`;

test('creates a table, finds and edits its items, and deletes it', async ({
  page,
  functionName: name,
}) => {
  test.slow();
  await page.goto('/dynamodb/tables');
  await click(page, 'Create table');
  await click(page, 'Create table');
  await expect(
    page.getByText('The table name must be between 3 and 255 characters.'),
  ).toBeVisible();
  await page.getByLabel('Table name').fill(name);
  await page.getByLabel('Partition key', { exact: true }).fill('customer');
  await page.getByLabel('Sort key - optional').fill('order');
  await pick(page, /^Type of the sort key/, 'Number');
  await click(page, 'Create table');
  await expect(row(page, name)).toContainText('order (Number)');
  await page.getByRole('link', { name, exact: true }).click();
  await click(page, 'Explore table items');

  const create = async (item: string) => {
    await click(page, 'Create item');
    await writeCode(page, 'Attributes', item);
    await click(page, 'Create item');
  };
  await create('{"customer": {"S": "asha"}, "order": {"N": "1"}, "city": {"S": "Pune"}}');
  await expect(row(page, 'asha')).toContainText('Pune');
  // The same key again must not replace the item.
  await create('{"customer": {"S": "asha"}, "order": {"N": "1"}}');
  await expect(page.getByText('ConditionalCheckFailedException')).toBeVisible();
  await writeCode(page, 'Attributes', '{"customer": {"S": "asha"}, "order": {"N": "2"}}');
  await click(page, 'Create item');
  await expect(row(page, 'asha')).toHaveCount(2);

  await page.getByRole('button', { name: 'Query', exact: true }).click();
  await click(page, 'Run');
  await expect(
    page.getByText('Enter a value for the partition key customer.').first(),
  ).toBeVisible();
  await page.getByLabel('customer (partition key)').fill('asha');
  await pick(page, /^Sort key condition/, /^Greater than$/);
  await page.getByLabel('order (sort key) - optional').fill('1');
  await click(page, 'Run');
  await expect(row(page, 'asha')).toHaveCount(1);
  await page.getByRole('link', { name: 'asha' }).click();
  await page.getByText('View DynamoDB JSON').click();
  await expect(page.getByLabel('Attributes')).toContainText('"order": 2');
  await writeCode(page, 'Attributes', '{"customer": "asha", "order": 3}');
  await click(page, 'Save changes');
  await expect(page.getByText(/The key order of an item cannot be changed/)).toBeVisible();
  await writeCode(page, 'Attributes', '{"customer": "asha", "order": 2, "paid": true}');
  await click(page, 'Save changes');
  await expect(row(page, 'asha').filter({ hasText: 'true' })).toHaveCount(1);
  await row(page, 'asha').filter({ hasText: 'true' }).getByRole('checkbox').click();
  await click(page, 'Delete items');
  await confirm(page, 'Delete items');
  await expect(row(page, 'asha')).toHaveCount(1);

  await page.goto(`/dynamodb/tables/${name}`);
  await menu(page, 'Actions', 'Create index');
  await page.getByLabel('Partition key', { exact: true }).fill('city');
  await click(page, 'Create index');
  await expect(row(page, 'city-index')).toContainText('city (String)');
  await menu(page, 'Actions', 'Edit settings');
  await page.getByLabel('Turn on deletion protection').check();
  await click(page, 'Save changes');
  await button(page, 'Actions').first().click();
  await expect(page.getByRole('menuitem', { name: 'Delete table' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await menu(page, 'Actions', 'Edit settings');
  await page.getByLabel('Turn on deletion protection').uncheck();
  await click(page, 'Save changes');
  await menu(page, 'Actions', 'Delete table');
  await confirmDeletion(page, name, 'table');
  await expect(row(page, name)).toHaveCount(0);
});

test('sends a message through a topic to a queue', async ({ page, functionName: name }) => {
  test.slow();
  await page.goto('/sqs/queues');
  await click(page, 'Create queue');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByRole('spinbutton', { name: 'Visibility timeout' }).fill('13');
  await pick(page, /Unit of the visibility timeout/, 'Hours');
  await click(page, 'Create queue');
  await expect(page.getByText('The visibility timeout must be between 0 and 43,200')).toBeVisible();
  await page.getByRole('spinbutton', { name: 'Visibility timeout' }).fill('1');
  await click(page, 'Create queue');
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.getByText('1 Hour')).toBeVisible();

  await page.goto('/sns/topics');
  await click(page, 'Create topic');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await click(page, 'Create topic');
  await click(page, 'Create subscription');
  await pick(page, /^Protocol/, 'Amazon SQS');
  await pick(page, /^Endpoint/, name);
  await page.getByLabel('Enable raw message delivery').check();
  await click(page, 'Create subscription');
  await expect(page.getByText('Confirmed')).toBeVisible();
  await page.getByRole('link', { name, exact: true }).click();
  await click(page, 'Publish message');
  await page.getByLabel('Message body to send to the endpoint').fill('from the topic');
  await click(page, 'Publish message');
  await expect(page.getByText(`Successfully published a message to topic ${name}.`)).toBeVisible();

  await page.goto(`/sqs/queues/${name}/messages`);
  await page.getByLabel('Message body').fill('sent by hand');
  await click(page, 'Send message');
  await expect(page.getByText('Your message has been sent')).toBeVisible();
  await click(page, 'Poll for messages');
  await expect(row(page, 'from the topic')).toBeVisible();
  await row(page, 'sent by hand').getByRole('checkbox').click();
  await click(page, 'View details');
  await expect(page.getByRole('dialog')).toContainText('sent by hand');
  await page.keyboard.press('Escape');
  await click(page, 'Delete');
  await confirm(page, 'Delete');
  await expect(row(page, 'sent by hand')).toHaveCount(0);

  await page.goto(`/sqs/queues/${name}`);
  await menu(page, 'Actions', 'Purge');
  await confirm(page, 'Purge');
  await expect(page.getByText(`Successfully purged queue ${name}.`)).toBeVisible();
  await menu(page, 'Actions', 'Delete queue');
  await confirmDeletion(page, name, 'queue');
  await expect(row(page, name)).toHaveCount(0);
});

test('edits a queue and a subscription without losing settings', async ({
  page,
  functionName: name,
}) => {
  const Policy = JSON.stringify({ Version: '2012-10-17', Statement: [] });
  await call('sqs', 'CreateQueue', { QueueName: `${name}-dead`, Attributes: {} });
  await call('sqs', 'CreateQueue', { QueueName: name, Attributes: { DelaySeconds: '7', Policy } });
  await page.goto(`/sqs/queues/${name}/edit`);
  await page.getByLabel('Dead-letter queue').check();
  await click(page, 'Save');
  await expect(page.getByText('Choose a dead-letter queue.')).toBeVisible();
  await pick(page, /^Choose queue/, `${name}-dead`);
  await click(page, 'Save');
  await expect(page.getByText(arnOf('sqs', `${name}-dead`))).toBeVisible();
  await expect(page.getByText('7 Seconds')).toBeVisible();
  await tab(page, 'Access policy');
  await expect(page.getByText('"2012-10-17"')).toBeVisible();

  await call('sns', 'CreateTopic', { Name: name, Attributes: {} });
  await call('sns', 'Subscribe', {
    TopicArn: arnOf('sns', name),
    Protocol: 'sqs',
    Endpoint: arnOf('sqs', name),
    ReturnSubscriptionArn: true,
    Attributes: {},
  });
  await page.goto(`/sns/topics/${name}`);
  await page.getByRole('link', { name: arnOf('sqs', name) }).click();
  await menu(page, 'Actions', 'Edit');
  await writeCode(page, 'Subscription filter policy', '[');
  await click(page, 'Save changes');
  await expect(page.getByText('The filter policy must be a JSON object.')).toBeVisible();
  await writeCode(page, 'Subscription filter policy', '{"store": ["north"]}');
  await click(page, 'Save changes');
  await expect(page.locator('code', { hasText: '{"store": ["north"]}' })).toBeVisible();
});

test('connects a queue to a function and a topic to an alarm', async ({
  page,
  functionName: name,
}) => {
  await call('sqs', 'CreateQueue', { QueueName: name, Attributes: {} });
  await call('sns', 'CreateTopic', { Name: name, Attributes: {} });
  await page.goto('/lambda/create-function');
  await page.getByLabel('Function name').fill(name);
  await click(page, 'Create function');
  await menu(page, 'Actions', 'Add trigger');
  await pick(page, /^SQS queue/, name);
  await click(page, 'Add');
  await expect(row(page, `SQS: ${name}`)).toContainText('Enabled');
  await page.goto(`/sqs/queues/${name}?tab=triggers`);
  await expect(row(page, name)).toContainText('Enabled');

  await call('cloudwatch', 'PutMetricAlarm', {
    AlarmName: name,
    Namespace: name,
    MetricName: 'Orders',
    Statistic: 'Sum',
    Period: 300,
    EvaluationPeriods: 1,
    DatapointsToAlarm: 1,
    Threshold: 10,
    ComparisonOperator: 'GreaterThanThreshold',
    TreatMissingData: 'missing',
  });
  await page.goto(`/cloudwatch/alarms/${name}/edit`);
  await pick(page, /^In alarm/, name);
  await page.keyboard.press('Escape');
  await click(page, 'Update alarm');
  await tab(page, 'Actions');
  await expect(page.getByText(arnOf('sns', name))).toBeVisible();
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`DynamoDB is accessible in ${colorScheme} mode`, async ({ page, functionName: name }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    await call('dynamodb', 'CreateTable', {
      TableName: name,
      KeySchema: [{ AttributeName: 'id', KeyType: 'HASH' }],
      AttributeDefinitions: [{ AttributeName: 'id', AttributeType: 'S' }],
      BillingMode: 'PAY_PER_REQUEST',
      TableClass: 'STANDARD',
      DeletionProtectionEnabled: false,
    });
    await call('dynamodb', 'PutItem', { TableName: name, Item: { id: { S: 'a' } } });
    const table = `dynamodb/tables/${name}`;
    await visit(page, [
      'dynamodb/tables',
      'dynamodb/create-table',
      table,
      `${table}?tab=indexes`,
      `${table}?tab=backups`,
      `${table}?tab=streams`,
      `${table}/edit`,
      `${table}/create-index`,
      `${table}/time-to-live`,
      `${table}/stream`,
      `${table}/items`,
      `${table}/create-item`,
    ]);
  });
  test(`SQS and SNS are accessible in ${colorScheme} mode`, async ({
    page,
    functionName: name,
  }) => {
    test.setTimeout(90_000);
    await page.emulateMedia({ colorScheme });
    await call('sqs', 'CreateQueue', { QueueName: name, Attributes: {} });
    await call('sns', 'CreateTopic', { Name: name, Attributes: {} });
    await visit(page, [
      'sqs/queues',
      'sqs/create-queue',
      `sqs/queues/${name}`,
      `sqs/queues/${name}/edit`,
      `sqs/queues/${name}/messages`,
      'sns/topics',
      'sns/create-topic',
      `sns/topics/${name}`,
      `sns/topics/${name}/edit`,
      `sns/topics/${name}/publish`,
      'sns/subscriptions',
      'sns/create-subscription',
    ]);
  });
}
async function visit(page: Page, paths: string[]) {
  for (const path of paths) {
    await page.goto(`/${path}`);
    await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
    await page.waitForLoadState('networkidle');
    await expectAccessible(page);
  }
}
