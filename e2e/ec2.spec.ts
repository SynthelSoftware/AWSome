import { expect, type Page } from '@playwright/test';
import { button, callEc2, choose, confirm, expectAccessible, row, tab, test } from './fixtures.ts';

const submit = (page: Page, name: string) => button(page, name).click();
async function menu(page: Page, name: string, item: string) {
  await button(page, name).first().click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
async function pick(page: Page, label: string | RegExp, option: string | RegExp) {
  await page.getByRole('button', { name: label }).click();
  await page.getByRole('option', { name: option }).click();
}
const state = (page: Page, text: string) =>
  expect(page.getByText(text, { exact: true }).first()).toBeVisible({ timeout: 45_000 });
const tags = (type: string, Value: string) =>
  [{ ResourceType: type, Tags: [{ Key: 'Name', Value }] }] as never;

test('launches an instance, changes it and terminates it', async ({ page, ec2Name }) => {
  // Starts and stops a real container.
  test.setTimeout(150_000);
  await page.goto('/ec2/instances');
  await submit(page, 'Launch instances');
  await page.getByLabel('Name', { exact: true }).fill(ec2Name);
  await page.getByRole('radio', { name: 'Windows' }).click();
  await expect(page.getByLabel('Allow RDP traffic from anywhere')).toBeChecked();
  await page.getByRole('radio', { name: 'Alpine' }).click();
  await expect(page.getByLabel('Allow SSH traffic from anywhere')).toBeChecked();
  await page.getByLabel('Allow HTTP traffic from the internet').check();
  await page.getByLabel('Size (GiB)').fill('0');
  await submit(page, 'Launch instance');
  await expect(page.getByText('Choose a key pair, or proceed without one.').first()).toBeVisible();
  await expect(page.getByText('The size must be between 1 and 65536 for gp3.')).toBeVisible();
  await page.getByLabel('Size (GiB)').fill('9');

  await submit(page, 'Create key pair');
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Key pair name').fill(ec2Name);
  const download = page.waitForEvent('download');
  await confirm(page, 'Create key pair');
  expect((await download).suggestedFilename()).toBe(`${ec2Name}.pem`);
  await expect(
    page.getByRole('button', { name: new RegExp(`Key pair name.*${ec2Name}`) }),
  ).toBeVisible();

  await submit(page, 'Advanced details');
  await page.getByLabel('User data - optional').fill('#!/bin/sh\necho "héllo" > /tmp/hello');
  await submit(page, 'Launch instance');
  await expect(page.getByText('Successfully started the launch').first()).toBeVisible();
  await submit(page, 'View instance');
  await state(page, 'Running');
  await expect(page.getByText('echo "héllo" > /tmp/hello')).toBeVisible();
  await tab(page, 'Storage');
  await expect(row(page, '/dev/xvda')).toContainText('9 GiB');
  await tab(page, 'Security');
  await page.getByRole('link', { name: /^sg-/ }).click();
  await expect(row(page, 'TCP 80')).toContainText('0.0.0.0/0');

  await page.goto('/ec2/instances');
  await page.getByLabel('Find instances').fill(ec2Name);
  await page.getByRole('checkbox', { name: new RegExp(`^Select ${ec2Name}`) }).click();
  await expect(page.getByRole('tab', { name: 'Networking' })).toBeVisible();
  await button(page, 'Actions').first().click();
  await expect(page.getByRole('menuitem', { name: 'Change instance type' })).toBeDisabled();
  await page.keyboard.press('Escape');
  await menu(page, 'Instance state', 'Stop instance');
  await confirm(page, 'Stop');
  await expect(row(page, ec2Name)).toContainText('Stopped', { timeout: 45_000 });
  await menu(page, 'Actions', 'Change instance type');
  await pick(page, /^Instance type/, 't3.small');
  await submit(page, 'Save changes');
  await expect(page.getByText('t3.small', { exact: true })).toBeVisible();
  await menu(page, 'Instance state', 'Terminate instance');
  await confirm(page, 'Terminate');
  await state(page, 'Terminated');
});

test('creates, modifies, copies and deletes a volume', async ({ page, ec2Name }) => {
  test.setTimeout(60_000);
  await page.goto('/ec2/volumes');
  await submit(page, 'Create volume');
  await page.getByLabel('Name tag').fill(ec2Name);
  await page.getByLabel('Size (GiB)').fill('10');
  await submit(page, 'Create volume');
  await expect(page.getByText('Choose an Availability Zone.')).toBeVisible();
  await pick(page, /^Availability Zone/, 'us-east-1a');
  await submit(page, 'Create volume');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(ec2Name);

  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  await menu(page, 'Actions', 'Modify volume');
  await page.getByLabel('Size (GiB)').fill('5');
  await submit(page, 'Save changes');
  await expect(page.getByText('A volume cannot become smaller.')).toBeVisible();
  await page.getByLabel('Size (GiB)').fill('12');
  await submit(page, 'Save changes');
  await state(page, '12 GiB');

  await menu(page, 'Actions', 'Create snapshot');
  await page.getByLabel('Name tag').fill(`${ec2Name}-copy`);
  await submit(page, 'Create snapshot');
  await expect(row(page, `${ec2Name}-copy`)).toContainText('Completed', { timeout: 40_000 });

  await page.goto('/ec2/volumes');
  await page.getByRole('checkbox', { name: new RegExp(`^Select ${ec2Name}`) }).click();
  await menu(page, 'Actions', 'Delete volume');
  await page.getByLabel(/To confirm deletion/).fill(id);
  await confirm(page, 'Delete volume');
  await expect(row(page, ec2Name)).toHaveCount(0);
});

test('imports a key pair and refuses anything else', async ({ page, ec2Name }) => {
  await page.goto('/ec2/import-key-pair');
  await page.getByLabel('Key pair name').fill(ec2Name);
  await page.getByLabel('Public key').fill('-----BEGIN PRIVATE KEY-----');
  await submit(page, 'Import key pair');
  await expect(page.getByText(/Enter a public key that begins with/)).toBeVisible();
  // A public key made for this test. Nobody has the private one.
  const key = 'AAAAC3NzaC1lZDI1NTE5AAAAIJlU+F5AuhODk8yxtcty7niDzzMDECbwAGVI3DVoii6b';
  await page.getByLabel('Public key').fill(`ssh-ed25519 ${key} test`);
  await submit(page, 'Import key pair');
  await expect(row(page, ec2Name)).toContainText('ed25519');
});

test('shows public images and launches from one', async ({ page }) => {
  await page.goto('/ec2/images');
  await pick(page, /Filter by owner/, 'Public images');
  await page.getByLabel('Find AMIs').fill('alpine');
  await choose(page, 'alpine-linux-latest-x86_64 (ami-alpine)').click();
  await button(page, 'Actions').first().click();
  await expect(page.getByRole('menuitem', { name: 'Deregister AMI' })).toBeDisabled();
  await page.getByRole('menuitem', { name: 'Launch instance from AMI' }).click();
  await expect(page.getByRole('radio', { name: 'Alpine' })).toBeChecked();
});

const pages = {
  lists: ['instances', 'images', 'volumes', 'snapshots', 'key-pairs'],
  forms: [
    'launch-instance',
    'create-volume',
    'import-key-pair',
    'volumes/VOLUME',
    'volumes/VOLUME/modify',
    'volumes/VOLUME/attach',
  ],
};
for (const colorScheme of ['light', 'dark'] as const) {
  for (const [group, paths] of Object.entries(pages)) {
    test(`EC2 ${group} are accessible in ${colorScheme} mode`, async ({ page, ec2Name }) => {
      // Visits many pages.
      test.slow();
      const { VolumeId } = await callEc2('CreateVolume', {
        AvailabilityZone: 'us-east-1a',
        Size: 1,
        VolumeType: 'gp3',
        TagSpecifications: tags('volume', ec2Name),
      });
      await page.emulateMedia({ colorScheme });
      for (const path of paths) {
        await page.goto(`/ec2/${path.replace('VOLUME', VolumeId)}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectAccessible(page);
      }
    });
  }
}
