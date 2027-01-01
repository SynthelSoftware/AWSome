import type {
  ApigatewayOutputs,
  Apigatewayv2Outputs,
  CloudformationOutputs,
  RdsOutputs,
  SqsOutputs,
} from '@awsome/shared';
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
const health = 'http://localhost:4566/_floci/health';
/** Creating a database downloads its image, so that runs only where it was agreed to. */
const hasImages = Boolean(process.env.CI ?? process.env.AWSOME_RDS_IMAGES);

test('builds, deploys, calls and deletes a REST API', async ({ page, functionName: name }) => {
  await page.goto('/apigateway/create-api');
  await page.getByRole('radio', { name: 'REST API' }).check();
  await click(page, 'Create API');
  await expect(page.getByText('Enter a name for the API.')).toBeVisible();
  await page.getByLabel('API name').fill(name);
  await click(page, 'Create API');
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

  await click(page, 'Create resource');
  await page.getByLabel('Resource name').fill('orders');
  await click(page, 'Create resource');
  await expect(row(page, '/orders')).toBeVisible();
  await click(page, 'Create method');
  await pick(page, /^Resource/, '/orders');
  await pick(page, /^Integration type/, 'Mock');
  await click(page, 'Create method');
  await expect(row(page, '/orders')).toContainText('Mock');

  await page.getByRole('button', { name: 'Deploy API' }).first().click();
  await page.getByLabel('Stage name').fill('dev');
  await click(page, 'Deploy');
  const url = await row(page, 'dev').getByRole('link').getAttribute('href');
  expect(await (await fetch(`${url}orders`)).json()).toEqual({ message: 'Mock answer' });

  await tab(page, 'Resources');
  await row(page, '/orders').getByRole('radio').click();
  await click(page, 'Delete');
  await confirm(page, 'Delete');
  await expect(page.getByText('Successfully deleted the method.')).toBeVisible();

  await menu(page, 'Actions', 'Delete API');
  await confirmDeletion(page, name, 'API');
  await expect(page).toHaveURL(/\/apigateway\/apis$/);
  await expect(row(page, name)).toHaveCount(0);
});

test('creates an HTTP API with a route, and changes it', async ({ page, functionName: name }) => {
  await page.goto('/apigateway/create-api');
  await page.getByLabel('API name').fill(name);
  await page.getByText('Add an integration and a route now').click();
  await pick(page, /^Integration type/, 'HTTP URI');
  await page.getByLabel('Endpoint URL').fill(health);
  await page.getByLabel('Resource path').fill('/health');
  await click(page, 'Create');
  await page.getByRole('link', { name, exact: true }).click();
  await expect(row(page, 'ANY /health')).toContainText(health);

  await page.getByRole('button', { name: 'Create route' }).first().click();
  await page.getByLabel('Path', { exact: true }).fill('/second');
  await pick(page, /^Integration Create/, health);
  await click(page, 'Create');
  await expect(row(page, 'GET /second')).toContainText(health);

  await tab(page, 'Integrations');
  await expect(page.getByRole('columnheader', { name: 'Integration ID' })).toBeVisible();
  await row(page, health).getByRole('radio').click();
  await expect(button(page, 'Delete')).toBeDisabled();
  await tab(page, 'Stages');
  await expect(row(page, 'default')).toContainText('Enabled');

  await tab(page, 'CORS');
  await click(page, 'Edit');
  await page.getByLabel('Access-Control-Allow-Origin').fill('https://example.com');
  await page.getByLabel('Access-Control-Allow-Methods').fill('GET, POST');
  await click(page, 'Save changes');
  await expect(page.getByText('GET, POST')).toBeVisible();

  const { Items } = await call<Apigatewayv2Outputs['GetApis']>('apigatewayv2', 'GetApis', {});
  expect(Items!.find(({ Name }) => Name === name)!.CorsConfiguration).toMatchObject({
    AllowOrigins: ['https://example.com'],
    AllowMethods: ['GET', 'POST'],
  });
});

const template = (name: string) =>
  JSON.stringify({
    Parameters: {
      Suffix: { Type: 'String' },
      Password: { Type: 'String', NoEcho: true, Default: 'default' },
    },
    Resources: {
      Orders: {
        Type: 'AWS::SQS::Queue',
        Properties: { QueueName: { 'Fn::Sub': `${name}-\${Suffix}` } },
      },
      Access: {
        Type: 'AWS::IAM::Role',
        Properties: {
          RoleName: `${name}-role`,
          AssumeRolePolicyDocument: { Version: '2012-10-17', Statement: [] },
        },
      },
      Unknown: { Type: 'AWS::Nothing::Here' },
    },
    Outputs: { Url: { Value: { Ref: 'Orders' } } },
  });

test('creates, updates and deletes a stack', async ({ page, functionName: name }) => {
  test.slow();
  await page.goto('/cloudformation/stacks');
  await click(page, 'Create stack');
  await writeCode(page, 'Template', template(name));
  await expect(page.getByText('3 resource types, 2 parameters')).toBeVisible();
  await click(page, 'Next');
  await page.getByLabel('Stack name').fill(name);
  await click(page, 'Next');
  await expect(page.getByText('Enter a value for Suffix.')).toBeVisible();
  await page.getByLabel('Suffix').fill('one');
  await page.getByLabel('Password').fill('my-own-secret');
  await click(page, 'Next');
  await click(page, 'Next');
  await click(page, 'Submit');
  await expect(page.getByText('Confirm that the template may do this.')).toBeVisible();
  await page.getByText('I acknowledge that AWS CloudFormation').click();
  await click(page, 'View CLI command');
  await expect(page.getByText('"ParameterValue":"<hidden>"')).toBeVisible();
  await expect(page.getByText('my-own-secret')).toHaveCount(0);
  await click(page, 'Submit');
  await expect(page.getByText('CREATE_COMPLETE').first()).toBeVisible();
  await tab(page, 'Resources');
  // The emulator reports success for what it never made. The page must not repeat that.
  await expect(page.getByText('Some resources do not exist')).toBeVisible();
  await expect(row(page, 'Unknown')).toContainText('Not created');
  await expect(row(page, 'Orders')).toContainText('CREATE_COMPLETE');
  await tab(page, 'Outputs');
  await expect(row(page, 'Url')).toContainText(`${name}-one`);

  await click(page, 'Update stack');
  await expect(page.getByText('3 resource types, 2 parameters')).toBeVisible();
  await click(page, 'Next');
  await page.getByLabel('Suffix').fill('two');
  await click(page, 'Next');
  await click(page, 'Next');
  await page.getByText('I acknowledge that AWS CloudFormation').click();
  await click(page, 'Submit');
  await expect(page.getByText('UPDATE_COMPLETE').first()).toBeVisible();
  const queues = async () =>
    (await call<SqsOutputs['ListQueues']>('sqs', 'ListQueues', { QueueNamePrefix: name }))
      .QueueUrls ?? [];
  expect((await queues()).join()).toContain(`${name}-two`);

  await menu(page, 'Actions', 'Delete stack');
  await confirmDeletion(page, name, 'stack');
  await expect
    .poll(async () =>
      (
        await call<CloudformationOutputs['DescribeStacks']>('cloudformation', 'DescribeStacks', {})
      ).Stacks?.map(({ StackName }) => StackName),
    )
    .not.toContain(name);
  expect(await queues()).toEqual([]);
});

test('checks a new database before it is sent', async ({ page, functionName: name }) => {
  await page.goto('/rds/databases');
  await click(page, 'Create database');
  await page.getByRole('radio', { name: 'PostgreSQL' }).check();
  await expect(page.getByLabel('Master username')).toHaveValue('postgres');
  await page.getByLabel('DB instance identifier').fill(name);
  await page.getByLabel('Master password', { exact: true }).fill('with/slash');
  await page.getByLabel('Confirm master password').fill('different');
  await click(page, 'Create database');
  await expect(page.getByText('The passwords do not match.').first()).toBeVisible();
  await page.getByLabel('Confirm master password').fill('with/slash');
  await click(page, 'Create database');
  await expect(page.getByText('must not contain a slash').first()).toBeVisible();
  await expect(page).toHaveURL(/create-database$/);
});

test('creates a database, and deletes it only after its snapshot', async ({
  page,
  functionName: name,
}) => {
  test.skip(!hasImages, 'needs a database image');
  test.setTimeout(300_000);
  const ready = { timeout: process.env.CI ? 200_000 : 60_000 };
  await page.goto('/rds/create-database');
  await page.getByRole('radio', { name: 'PostgreSQL' }).check();
  await page.getByLabel('DB instance identifier').fill(name);
  await page.getByLabel('Master password', { exact: true }).fill('only-for-tests');
  await page.getByLabel('Confirm master password').fill('only-for-tests');
  // Chosen once the lists have loaded.
  await expect(page.getByRole('button', { name: /^Engine version \d/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^DB instance class db\./ })).toBeVisible();
  await click(page, 'Create database');
  await expect(row(page, name)).toContainText(/available/i, ready);
  await page.getByRole('link', { name, exact: true }).click();
  await expect(page.getByText(/^psql -h localhost -p 70\d\d -U postgres/)).toBeVisible();
  await menu(page, 'Actions', 'Modify');
  await page.getByLabel('Allocated storage (GiB)').fill('30');
  await click(page, 'Modify DB instance');
  await expect(page.getByText('30 GiB')).toBeVisible();

  const remove = async (snapshot: string) => {
    await page.goto(`/rds/databases/${name}/delete`);
    await page.getByLabel('Final snapshot name').fill(snapshot);
    await page.getByLabel(/To confirm deletion/).fill('delete me');
    await click(page, 'Delete');
  };
  const databases = async () =>
    (
      await call<RdsOutputs['DescribeDBInstances']>('rds', 'DescribeDBInstances', {})
    ).DBInstances?.map((one) => one.DBInstanceIdentifier) ?? [];
  const taken = `${name}-taken`;
  await call('rds', 'CreateDBSnapshot', {
    DBInstanceIdentifier: name,
    DBSnapshotIdentifier: taken,
  });
  // The snapshot fails because its name is in use, so the database must stay.
  await remove(taken);
  await expect(page.getByText(/already exists/i).first()).toBeVisible();
  expect(await databases()).toContain(name);
  await remove(`${name}-final`);
  await expect(page).toHaveURL(/\/rds\/databases$/);
  await expect.poll(databases, ready).not.toContain(name);

  await page.goto('/rds/snapshots');
  await expect(row(page, `${name}-final`)).toContainText(/available/i);
  await page.goto(`/rds/snapshots/${name}-final/restore`);
  await page.getByLabel('DB instance identifier').fill(`${name}-again`);
  await click(page, 'Restore DB instance');
  await expect(row(page, `${name}-again`)).toContainText(/available/i, ready);
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`API, stack and database pages are accessible in ${colorScheme} mode`, async ({
    page,
    functionName: name,
  }) => {
    test.setTimeout(150_000);
    await page.emulateMedia({ colorScheme });
    const { id } = await call<ApigatewayOutputs['CreateRestApi']>('apigateway', 'CreateRestApi', {
      name,
      endpointConfiguration: { types: ['REGIONAL'] },
    });
    const { ApiId } = await call<Apigatewayv2Outputs['CreateApi']>('apigatewayv2', 'CreateApi', {
      Name: name,
      ProtocolType: 'HTTP',
    });
    await call('cloudformation', 'CreateStack', {
      StackName: name,
      TemplateBody: template(name),
      Parameters: [{ ParameterKey: 'Suffix', ParameterValue: 'a' }],
      Capabilities: ['CAPABILITY_NAMED_IAM'],
      EnableTerminationProtection: false,
    });
    const paths = [
      'apigateway/apis',
      'apigateway/create-api',
      ...['', '/edit', '/tags', '/create-resource', '/create-method', '/deploy', '?tab=stages'].map(
        (page) => `apigateway/apis/${id}${page}`,
      ),
      ...['', '/create-route', '/create-stage', '/cors', '?tab=integrations', '?tab=cors'].map(
        (page) => `apigateway/apis/${ApiId}${page}`,
      ),
      'cloudformation/stacks',
      'cloudformation/create-stack',
      ...['', '?tab=resources', '?tab=template'].map(
        (page) => `cloudformation/stacks/${name}${page}`,
      ),
      'rds/databases',
      'rds/create-database',
      'rds/snapshots',
    ];
    for (const path of paths) {
      await page.goto(`/${path}`);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectAccessible(page);
    }
  });
}
