import { expect, type Page } from '@playwright/test';
import { button, callEc2, choose, confirm, expectAccessible, row, tab, test } from './fixtures.ts';

const named = (type: string, Value: string) =>
  [{ ResourceType: type, Tags: [{ Key: 'Name', Value }] }] as never;

async function createVpc(name: string) {
  const { Vpc } = await callEc2('CreateVpc', {
    CidrBlock: '10.20.0.0/16',
    TagSpecifications: named('vpc', name),
  });
  return Vpc.VpcId;
}
async function createSubnet(VpcId: string, name: string, CidrBlock = '10.20.1.0/24') {
  const { Subnet } = await callEc2('CreateSubnet', {
    VpcId,
    CidrBlock,
    AvailabilityZone: 'us-east-1a',
    TagSpecifications: named('subnet', name),
  });
  return Subnet.SubnetId;
}
/** Opens a select and takes an option. */
async function pick(page: Page, label: string, option: string | RegExp) {
  await page.getByRole('button', { name: new RegExp(`^${label}`) }).click();
  await page.getByRole('option', { name: option }).click();
}
const submit = (page: Page, name: string) => button(page, name).click();

test('builds a public subnet from scratch', async ({ page, vpcName }) => {
  await page.goto('/vpc/vpcs');
  await expect(row(page, '172.31.0.0/16')).toContainText('Yes');
  await submit(page, 'Create VPC');
  await page.getByLabel('Name tag').fill(vpcName);
  await page.getByLabel('IPv4 CIDR').fill('10.20.0.0/8');
  await submit(page, 'Create VPC');
  await expect(page.getByText(/must be between \/16 and \/28\.$/)).toBeVisible();
  await page.getByLabel('IPv4 CIDR').fill('10.20.0.0/16');
  await submit(page, 'View CLI command');
  await expect(page.getByText(/aws ec2 create-vpc/)).toContainText('--cidr-block 10.20.0.0/16');
  await submit(page, 'Create VPC');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(vpcName);

  await tab(page, 'Subnets');
  await submit(page, 'Create subnet');
  await expect(page.getByText('The VPC has 10.20.0.0/16.')).toBeVisible();
  await page.getByLabel('Name tag').fill('web');
  await pick(page, 'Availability Zone', 'us-east-1b');
  await page.getByLabel('IPv4 subnet CIDR block').fill('10.30.1.0/24');
  await submit(page, 'Create subnet');
  await expect(page.getByText('InvalidSubnet.Range')).toBeVisible();
  await page.getByLabel('IPv4 subnet CIDR block').fill('10.20.1.0/24');
  await submit(page, 'Create subnet');
  await expect(row(page, 'web')).toContainText('us-east-1b');

  await page.getByRole('link', { name: 'Internet gateways' }).click();
  await submit(page, 'Create internet gateway');
  await page.getByLabel('Name tag').fill(`${vpcName}-igw`);
  await submit(page, 'Create internet gateway');
  await submit(page, 'Attach to VPC');
  await pick(page, 'VPC', new RegExp(vpcName));
  await submit(page, 'Attach internet gateway');
  await expect(page.getByText('Attached', { exact: true })).toBeVisible();
  await expect(button(page, 'Delete')).toBeDisabled();

  await page.getByRole('link', { name: /^vpc-/ }).click();
  await tab(page, 'Route tables');
  await submit(page, 'Create route table');
  await page.getByLabel('Name tag').fill('public');
  await submit(page, 'Create route table');
  await submit(page, 'Edit routes');
  await expect(page.getByLabel('Destination of route 1')).toBeDisabled();
  await submit(page, 'Add route');
  await page.getByLabel('Destination of route 2').fill('0.0.0.0/0');
  await submit(page, 'Save changes');
  await expect(page.getByText('Choose an internet gateway.')).toBeVisible();
  await pick(page, 'Target Target of route 2', new RegExp(`${vpcName}-igw`));
  await submit(page, 'Save changes');
  await expect(row(page, '0.0.0.0/0')).toContainText('igw-');

  await page.getByRole('link', { name: /^vpc-/ }).click();
  await expect(row(page, 'web')).toContainText('No route');
  await page.getByRole('link', { name: /^subnet-/ }).click();
  await submit(page, 'Edit route table association');
  await page.getByRole('radio', { name: 'Another route table' }).click();
  await pick(page, 'Route table', /public/);
  await submit(page, 'Save changes');
  await expect(row(page, '0.0.0.0/0')).toContainText('igw-');
  await page.getByRole('link', { name: /^vpc-/ }).click();
  await expect(row(page, 'web')).toContainText('igw-');
  await expectAccessible(page);

  await submit(page, 'Delete');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveText([
    /^Detach internet gateway/,
    /^Delete internet gateway/,
    /^Delete subnet web/,
    /^Delete route table public/,
    /^Delete VPC/,
  ]);
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  await dialog.getByLabel(/To confirm deletion/).fill(id);
  await confirm(page, 'Delete VPC');
  await expect(page.getByText(`Successfully deleted VPC "${id}".`)).toBeVisible();
  expect(
    (await callEc2('DescribeVpcs', { Filters: [{ Name: 'vpc-id', Values: [id] }] })).Vpcs,
  ).toEqual([]);
});

test('edits DNS, public addresses and tags', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  const SubnetId = await createSubnet(VpcId, 'one');
  await page.goto(`/vpc/vpcs/${VpcId}`);
  await submit(page, 'Edit DNS settings');
  await submit(page, 'Save changes');
  await expect(page.getByText('Nothing has changed.')).toBeVisible();
  await page.getByRole('checkbox', { name: 'Enable DNS hostnames' }).click();
  await submit(page, 'Save changes');
  await expect(page.getByText('Successfully edited DNS settings.')).toBeVisible();
  expect(
    await callEc2('DescribeVpcAttribute', { VpcId, Attribute: 'enableDnsHostnames' }),
  ).toMatchObject({ EnableDnsHostnames: { Value: true } });

  await page.goto(`/vpc/subnets/${SubnetId}`);
  await submit(page, 'Edit settings');
  await page.getByRole('checkbox', { name: /Enable auto-assign/ }).click();
  await submit(page, 'Save changes');
  await expect(page.getByText('Enabled', { exact: true })).toBeVisible();

  await tab(page, 'Tags');
  await submit(page, 'Edit tags');
  await page.getByLabel('Value of tag 1').fill('renamed');
  await submit(page, 'Save changes');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`renamed (${SubnetId})`);
});

test('runs a NAT gateway and explains what blocks a deletion', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  const SubnetId = await createSubnet(VpcId, 'one');
  await page.goto('/vpc/elastic-ips');
  const before = (await callEc2('DescribeAddresses', {})).Addresses ?? [];
  await submit(page, 'Allocate Elastic IP address');
  await confirm(page, 'Allocate Elastic IP address');
  await expect(page.getByText('Successfully allocated an Elastic IP address.')).toBeVisible();
  const { Addresses = [] } = await callEc2('DescribeAddresses', {});
  const { AllocationId, PublicIp } = Addresses.find(
    (address) => !before.some((old) => old.AllocationId === address.AllocationId),
  )!;
  // Named, so that it is released even when this test fails.
  await callEc2('CreateTags', {
    Resources: [AllocationId],
    Tags: [{ Key: 'Name', Value: vpcName }],
  });

  await page.goto(`/vpc/create-nat-gateway?vpc=${VpcId}`);
  await pick(page, 'Subnet', new RegExp(SubnetId));
  await submit(page, 'Create NAT gateway');
  await expect(page.getByText('A public NAT gateway needs an Elastic IP address.')).toBeVisible();
  await pick(page, 'Elastic IP address', new RegExp(vpcName));
  await submit(page, 'Create NAT gateway');
  await expect(page.getByText('Available', { exact: true })).toBeVisible();
  await expect(page.getByText(PublicIp)).toBeVisible();

  await page.goto('/vpc/elastic-ips');
  await choose(page, `${vpcName} (${PublicIp})`).click();
  await expect(button(page, 'Release')).toBeDisabled();

  await page.goto(`/vpc/vpcs/${VpcId}?tab=nat-gateways`);
  await button(page, 'Delete').first().click();
  await expect(page.getByText(/The VPC is still in use.*NAT Gateway nat-/)).toBeVisible();
  await expect(button(page, 'Delete VPC')).toBeDisabled();
  await submit(page, 'Cancel');

  await page.getByRole('link', { name: /^nat-/ }).click();
  await page.waitForURL(/nat-gateways\/nat-/);
  const id = new URL(page.url()).pathname.split('/').at(-1)!;
  await submit(page, 'Delete');
  await page.getByLabel(/To confirm deletion/).fill(id);
  await confirm(page, 'Delete NAT gateway');
  await expect(page.getByText(`Successfully deleted NAT gateway "${id}".`)).toBeVisible();
  await page.goto('/vpc/elastic-ips');
  await choose(page, `${vpcName} (${PublicIp})`).click();
  await submit(page, 'Release');
  await confirm(page, 'Release');
  await expect(row(page, PublicIp)).toHaveCount(0);
});

test('manages security groups that refer to each other', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  const db = await callEc2('CreateSecurityGroup', {
    VpcId,
    GroupName: 'db',
    Description: 'Databases',
  });
  await page.goto(`/vpc/vpcs/${VpcId}?tab=security-groups`);
  await submit(page, 'Create security group');
  await page.getByLabel('Security group name').fill('sg-web');
  await page.getByLabel('Description').fill('Web servers');
  await submit(page, 'Create security group');
  await expect(page.getByText(/cannot start with "sg-"/)).toBeVisible();
  await page.getByLabel('Security group name').fill('web');
  await submit(page, 'Create security group');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('web (sg-');
  const web = new URL(page.url()).pathname.split('/').at(-1)!;

  // Two rules at once, as on AWS.
  await submit(page, 'Edit inbound rules');
  await submit(page, 'Add rule');
  await pick(page, 'Source type Source type of rule 1', 'Anywhere-IPv4');
  await submit(page, 'Save rules');
  await expect(page.getByText('Enter a port or a range of ports.')).toBeVisible();
  await page.getByLabel('Port range of rule 1').fill('8000-8100');
  await submit(page, 'Add rule');
  await pick(page, 'Type Type of rule 2', 'SSH');
  await page.getByLabel('Source of rule 2').fill('10.0.0.0/8');
  await submit(page, 'Save rules');
  await expect(row(page, '8000 - 8100')).toContainText('0.0.0.0/0');
  await expect(row(page, '10.0.0.0/8')).toContainText('22');

  // Editing one rule and deleting the other leaves exactly one.
  await submit(page, 'Edit inbound rules');
  const ssh = (await page.getByLabel('Port range of rule 1').inputValue()) === '22' ? 1 : 2;
  await page.getByLabel(`Description of rule ${ssh}`).fill('office');
  await submit(page, `Delete rule ${3 - ssh}`);
  await submit(page, 'Save rules');
  await expect(row(page, '10.0.0.0/8')).toContainText('office');
  await expect(row(page, '8000 - 8100')).toHaveCount(0);

  await page.goto(`/vpc/security-groups/${db.GroupId}/edit-rules?side=inbound`);
  await submit(page, 'Add rule');
  await pick(page, 'Type Type of rule 1', 'PostgreSQL');
  await pick(page, 'Source type Source type of rule 1', 'Security group');
  await pick(page, 'Source Source of rule 1', new RegExp(web));
  await submit(page, 'Save rules');
  await expect(row(page, '5432')).toContainText(web);

  await tab(page, 'Outbound rules');
  await expect(row(page, '0.0.0.0/0')).toContainText('All');
  await submit(page, 'Edit outbound rules');
  await submit(page, 'Delete rule 1');
  await submit(page, 'Save rules');
  await expect(page.getByText('No outbound rules')).toBeVisible();

  // The VPC cannot be deleted before the rule that links the groups.
  await page.goto(`/vpc/vpcs/${VpcId}`);
  await submit(page, 'Delete');
  await expect(page.getByText(/Delete rules of security group db/)).toBeVisible();
  await page.getByLabel(/To confirm deletion/).fill(VpcId);
  await confirm(page, 'Delete VPC');
  await expect(page.getByText(`Successfully deleted VPC "${VpcId}".`)).toBeVisible();
});

test('manages network ACL rules and gives a subnet another ACL', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  const SubnetId = await createSubnet(VpcId, 'one');
  await page.goto(`/vpc/create-network-acl?vpc=${VpcId}`);
  await page.getByLabel('Name tag').fill('strict');
  await submit(page, 'Create network ACL');
  await expect(row(page, 'rule 32767')).toContainText('*');
  const acl = new URL(page.url()).pathname.split('/').at(-1)!;

  await submit(page, 'Add rule');
  await expect(page.getByLabel('Rule number')).toHaveValue('100');
  await pick(page, 'Protocol', 'TCP');
  await page.getByLabel('Port range').fill('443');
  await page.getByLabel('Source').fill('0.0.0.0/0');
  await submit(page, 'Add rule');
  await expect(row(page, '443')).toContainText('Allow');
  await choose(page, 'rule 100').click();
  await submit(page, 'Edit');
  await expect(page.getByLabel('Port range')).toHaveValue('443-443');
  await page.getByRole('radio', { name: 'Deny' }).click();
  await submit(page, 'Save changes');
  await expect(row(page, '443')).toContainText('Deny');
  await choose(page, 'rule 32767').click();
  await expect(button(page, 'Delete').last()).toBeDisabled();
  await choose(page, 'rule 100').click();
  await button(page, 'Delete').last().click();
  await confirm(page, 'Delete');
  await expect(row(page, '443')).toHaveCount(0);

  await page.goto(`/vpc/subnets/${SubnetId}?tab=acl`);
  await submit(page, 'Edit network ACL association');
  await pick(page, 'Network ACL', /strict/);
  await submit(page, 'Save changes');
  await page.goto(`/vpc/subnets/${SubnetId}?tab=acl`);
  await expect(row(page, 'strict')).toBeVisible();

  // Floci would otherwise keep the ACL in use for good.
  await button(page, 'Delete').click();
  await expect(page.getByRole('dialog').getByRole('listitem')).toHaveText([
    `Move subnet ${SubnetId} to the default network ACL`,
    `Delete subnet one (${SubnetId})`,
  ]);
  await page.getByLabel(/To confirm deletion/).fill(SubnetId);
  await confirm(page, 'Delete subnet');
  await expect(page.getByText(`Successfully deleted subnet "${SubnetId}".`)).toBeVisible();
  await page.goto('/vpc/network-acls');
  await choose(page, `strict (${acl})`).click();
  await button(page, 'Delete').click();
  await page.getByLabel(/To confirm deletion/).fill(acl);
  await confirm(page, 'Delete network ACL');
  await expect(row(page, 'strict')).toHaveCount(0);
});

test('a route table in use cannot be deleted', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  const SubnetId = await createSubnet(VpcId, 'one');
  const { RouteTable } = await callEc2('CreateRouteTable', { VpcId });
  const { RouteTableId } = RouteTable;
  await callEc2('AssociateRouteTable', { RouteTableId, SubnetId });
  await page.goto(`/vpc/route-tables/${RouteTableId}?tab=subnets`);
  await expect(button(page, 'Delete')).toBeDisabled();
  await choose(page, `one (${SubnetId})`).click();
  await submit(page, 'Disassociate');
  await confirm(page, 'Disassociate');
  await expect(page.getByText('No associated subnets')).toBeVisible();
  await expect(button(page, 'Delete')).toBeEnabled();
});

test('a resource of another Region is reported as missing', async ({ page, vpcName }) => {
  const VpcId = await createVpc(vpcName);
  await page.addInitScript(() => localStorage.setItem('region', 'eu-west-1'));
  await page.goto(`/vpc/vpcs/${VpcId}`);
  await expect(page.getByText(`${VpcId} was not found`)).toBeVisible();
});

const pagesToCheck = {
  lists: ['vpcs', 'subnets', 'route-tables', 'internet-gateways'],
  'more lists': ['elastic-ips', 'nat-gateways', 'security-groups', 'network-acls'],
  'create pages': [
    'create-vpc',
    'create-subnet',
    'create-route-table',
    'create-internet-gateway',
    'create-nat-gateway',
    'create-security-group',
  ],
  details: [
    'vpcs/VPC',
    'subnets/SUBNET',
    'route-tables/TABLE',
    'security-groups/GROUP',
    'network-acls/ACL',
  ],
  'edit pages': [
    'vpcs/VPC/dns',
    'vpcs/VPC/tags',
    'subnets/SUBNET/route-table',
    'route-tables/TABLE/edit-routes',
    'security-groups/GROUP/edit-rules?side=outbound',
    'network-acls/ACL/rule?side=inbound',
  ],
};
for (const colorScheme of ['light', 'dark'] as const) {
  for (const [group, paths] of Object.entries(pagesToCheck)) {
    test(`VPC ${group} are accessible in ${colorScheme} mode`, async ({ page, vpcName }) => {
      const VpcId = await createVpc(vpcName);
      const Filters = [{ Name: 'vpc-id', Values: [VpcId] }];
      const ids: Record<string, string> = {
        VPC: VpcId,
        SUBNET: await createSubnet(VpcId, 'one'),
        TABLE: (await callEc2('DescribeRouteTables', { Filters })).RouteTables![0]!.RouteTableId,
        GROUP: (await callEc2('DescribeSecurityGroups', { Filters })).SecurityGroups![0]!.GroupId,
        ACL: (await callEc2('DescribeNetworkAcls', { Filters })).NetworkAcls![0]!.NetworkAclId,
      };
      await page.emulateMedia({ colorScheme });
      for (const path of paths) {
        await page.goto(`/vpc/${path.replace(/[A-Z]{3,}/, (key) => ids[key]!)}`);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await page.waitForLoadState('networkidle');
        await expectAccessible(page);
      }
    });
  }
}
