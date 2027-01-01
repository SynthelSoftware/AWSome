import type { ElbOutputs } from '@awsome/shared';
import { expect, type Page } from '@playwright/test';
import {
  button,
  call,
  callEc2,
  confirm,
  confirmDeletion,
  expectAccessible,
  menu,
  pick,
  row,
  tab,
  test,
} from './fixtures.ts';

const click = (page: Page, name: string) => button(page, name).click();

async function makeTemplate(name: string) {
  const { LaunchTemplate } = await callEc2('CreateLaunchTemplate', {
    LaunchTemplateName: name,
    LaunchTemplateData: { ImageId: 'ami-alpine', InstanceType: 't3.micro' },
  });
  return LaunchTemplate.LaunchTemplateId;
}
async function network() {
  const { Subnets = [] } = await callEc2('DescribeSubnets', {
    Filters: [{ Name: 'default-for-az', Values: ['true'] }],
  });
  const { VpcId } = Subnets[0]!;
  return { VpcId, subnets: Subnets.slice(0, 2).map(({ SubnetId }) => SubnetId) };
}
const makeTargetGroup = async (Name: string) =>
  (
    await call<ElbOutputs['CreateTargetGroup']>('elbv2', 'CreateTargetGroup', {
      Name,
      TargetType: 'instance',
      Protocol: 'HTTP',
      Port: 80,
      VpcId: (await network()).VpcId,
      HealthCheckProtocol: 'HTTP',
      HealthCheckPath: '/',
      HealthCheckIntervalSeconds: 30,
      HealthCheckTimeoutSeconds: 5,
      HealthyThresholdCount: 5,
      UnhealthyThresholdCount: 2,
      Matcher: { HttpCode: '200' },
    })
  ).TargetGroups[0]!.TargetGroupArn;

test('creates a target group and a load balancer that answers', async ({ page, scalingName }) => {
  test.setTimeout(60_000);
  await page.goto('/elb/target-groups');
  await click(page, 'Create target group');
  await page.getByLabel('Target group name').fill(scalingName);
  await page.getByLabel('Timeout (seconds)').fill('60');
  await click(page, 'Create target group');
  await expect(page.getByText('The timeout must be shorter than the interval.')).toBeVisible();
  await page.getByLabel('Timeout (seconds)').fill('5');
  await click(page, 'Create target group');
  await expect(page.getByRole('heading', { level: 1, name: scalingName })).toBeVisible();

  await page.goto('/elb/load-balancers');
  await click(page, 'Create load balancer');
  await page.getByLabel('Load balancer name').fill(scalingName);
  await page.getByLabel('HTTP port').fill('8087');
  await pick(page, /^Target group/, scalingName);
  await click(page, 'Create load balancer');
  await expect(page.getByText('Choose subnets in at least two Availability Zones.')).toBeVisible();
  await pick(page, /^Availability Zones and subnets/, /us-east-1a/, /us-east-1b/);
  await click(page, 'Create load balancer');
  await expect(page.getByRole('heading', { level: 1, name: scalingName })).toBeVisible();
  await expect(row(page, 'HTTP:8087')).toContainText(`Forward to ${scalingName}`);

  await page.getByRole('link', { name: 'HTTP:8087' }).click();
  await click(page, 'Add rule');
  await page.getByLabel('Value of condition 1').fill('/hello, /hi');
  await page.getByRole('radio', { name: 'Return fixed response' }).check();
  await page.getByLabel('Response code').fill('200');
  await page.getByLabel('Response body - optional').fill('from a rule');
  await page.getByLabel('Priority').fill('10');
  await click(page, 'Add rule');
  await expect(row(page, 'Path is /hello or /hi')).toContainText('Return fixed response 200');
  await expect
    .poll(async () => (await page.request.get('http://localhost:8087/hi')).text())
    .toBe('from a rule');

  await page.goto(`/elb/load-balancers/${scalingName}`);
  await menu(page, 'Actions', 'Edit load balancer attributes');
  await page.getByLabel('Connection idle timeout (seconds)').fill('75');
  await click(page, 'Save changes');
  await expect(page.getByText('75 seconds')).toBeVisible();
  await menu(page, 'Actions', 'Delete load balancer');
  await confirmDeletion(page, scalingName, 'load balancer');
  await expect(page.getByRole('heading', { level: 1, name: /^Load balancers/ })).toBeVisible();
  await expect(row(page, scalingName)).toHaveCount(0);
});

test('creates a launch template and versions of it', async ({ page, scalingName }) => {
  await page.goto('/autoscaling/launch-templates');
  await click(page, 'Create launch template');
  await page.getByLabel('Launch template name').fill(scalingName);
  await pick(page, /^Amazon Machine Image/, /alpine-linux-latest-x86_64/);
  await page.getByLabel('User data - optional').fill('echo one');
  await click(page, 'Create launch template');
  await page.getByRole('link', { name: scalingName }).click();
  await menu(page, 'Actions', 'Modify template (Create new version)');
  await expect(page.getByLabel('User data - optional')).toHaveValue('echo one');
  await page.getByLabel('User data - optional').fill('echo two');
  await click(page, 'Create template version');
  await expect(page.getByText('echo two')).toBeVisible();
  await click(page, 'Set default version');
  await confirm(page, 'Set default version');
  await expect(page.getByRole('button', { name: /2 \(Default\)/ })).toBeVisible();
});

test('runs an Auto Scaling group', async ({ page, scalingName }) => {
  // Starts a real container.
  test.setTimeout(120_000);
  await makeTemplate(scalingName);
  await page.goto('/autoscaling/groups');
  await click(page, 'Create Auto Scaling group');
  await click(page, 'Next');
  await expect(page.getByText('Enter a name for the Auto Scaling group.')).toBeVisible();
  await page.getByLabel('Auto Scaling group name').fill(scalingName);
  await pick(page, /^Launch template/, scalingName);
  await click(page, 'Next');
  await pick(page, /^Availability Zones and subnets/, /us-east-1a/);
  await click(page, 'Next');
  await click(page, 'Next');
  await page.getByLabel('Max desired capacity').fill('0');
  await click(page, 'Next');
  await expect(page.getByText(/must lie between the minimum/)).toBeVisible();
  await page.getByLabel('Max desired capacity').fill('2');
  await page.getByRole('radio', { name: 'Target tracking scaling policy' }).check();
  await click(page, 'Next');
  await click(page, 'Next');
  await expect(page.getByText('Desired 1, min 1, max 2')).toBeVisible();
  await click(page, 'Create Auto Scaling group');
  await expect(page.getByRole('heading', { level: 1, name: scalingName })).toBeVisible();
  await tab(page, 'Automatic scaling');
  await expect(row(page, 'Target Tracking Policy')).toContainText('CPU utilization at 50');
  await tab(page, 'Instance management');
  await expect(row(page, 't3.micro')).toContainText('InService', { timeout: 45_000 });

  await menu(page, 'Actions', 'Edit');
  await page.getByLabel('Min desired capacity').fill('0');
  await page.getByLabel('Desired capacity', { exact: true }).fill('0');
  await click(page, 'Update');
  await tab(page, 'Activity');
  await expect(row(page, 'Launching a new EC2 instance')).toContainText('Successful');
  await tab(page, 'Instance management');
  await expect(page.getByText('No instances', { exact: true })).toBeVisible({ timeout: 30_000 });
  await menu(page, 'Actions', 'Delete Auto Scaling group');
  await confirmDeletion(page, scalingName, 'Auto Scaling group');
  await expect(row(page, scalingName)).toHaveCount(0, { timeout: 20_000 });
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`load balancing and scaling are accessible in ${colorScheme} mode`, async ({
    page,
    scalingName,
  }) => {
    // Visits many pages.
    test.setTimeout(120_000);
    const template = await makeTemplate(scalingName);
    const { subnets } = await network();
    const TargetGroupArn = await makeTargetGroup(scalingName);
    const { LoadBalancers } = await call<ElbOutputs['CreateLoadBalancer']>(
      'elbv2',
      'CreateLoadBalancer',
      {
        Name: scalingName,
        Type: 'application',
        Scheme: 'internal',
        Subnets: subnets,
        SecurityGroups: [
          (
            await callEc2('DescribeSecurityGroups', {
              Filters: [{ Name: 'group-name', Values: ['default'] }],
            })
          ).SecurityGroups![0]!.GroupId,
        ],
      },
    );
    await call('elbv2', 'CreateListener', {
      LoadBalancerArn: LoadBalancers[0]!.LoadBalancerArn,
      Protocol: 'HTTP',
      Port: colorScheme === 'light' ? 9080 : 9081,
      DefaultActions: [{ Type: 'forward', TargetGroupArn }],
    });
    await call('autoscaling', 'CreateAutoScalingGroup', {
      AutoScalingGroupName: scalingName,
      LaunchTemplate: { LaunchTemplateId: template, Version: '$Default' },
      VPCZoneIdentifier: subnets[0],
      HealthCheckType: 'EC2',
      HealthCheckGracePeriod: 0,
      MinSize: 0,
      MaxSize: 0,
      DesiredCapacity: 0,
    });
    const port = colorScheme === 'light' ? 9080 : 9081;
    const balancer = `elb/load-balancers/${scalingName}`;
    await page.emulateMedia({ colorScheme });
    for (const path of [
      'elb/load-balancers',
      'elb/create-load-balancer',
      balancer,
      `${balancer}/listeners/${port}`,
      `${balancer}/listeners/${port}/add-rule`,
      'elb/target-groups',
      'elb/create-target-group',
      `elb/target-groups/${scalingName}`,
      'autoscaling/groups',
      'autoscaling/create-group',
      `autoscaling/groups/${scalingName}`,
      `autoscaling/groups/${scalingName}/edit`,
      `autoscaling/groups/${scalingName}/create-policy`,
      'autoscaling/launch-templates',
      'autoscaling/create-launch-template',
      `autoscaling/launch-templates/${template}`,
    ]) {
      await page.goto(`/${path}`);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForLoadState('networkidle');
      await expectAccessible(page);
    }
  });
}
