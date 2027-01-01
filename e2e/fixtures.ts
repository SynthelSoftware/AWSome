import { randomUUID } from 'node:crypto';
import { AxeBuilder } from '@axe-core/playwright';
import {
  regionHeader,
  type ApigatewayOutputs,
  type Apigatewayv2Outputs,
  type AutoscalingOutputs,
  type CloudformationOutputs,
  type CloudwatchOutputs,
  type DynamodbOutputs,
  type Ec2Input,
  type Ec2Operation,
  type Ec2Outputs,
  type ElbOutputs,
  type IamInput,
  type IamOperation,
  type IamOutputs,
  type LambdaOutputs,
  type LogsOutputs,
  type RdsOutputs,
  type S3Input,
  type S3Operation,
  type S3Outputs,
  type SnsOutputs,
  type SqsOutputs,
} from '@awsome/shared';
import { expect, test as base, type Page } from '@playwright/test';

const api = 'http://localhost:3100';

type Output<Name extends S3Operation> = Name extends keyof S3Outputs ? S3Outputs[Name] : object;

export async function callS3<Name extends S3Operation>(
  operation: Name,
  input: S3Input<Name>,
  region = 'us-east-1',
): Promise<Output<Name>> {
  const response = await fetch(`${api}/api/s3/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: region },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Output<Name>;
}

export async function callIam<Name extends IamOperation>(operation: Name, input: IamInput<Name>) {
  const response = await fetch(`${api}/api/iam/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: 'us-east-1' },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Name extends keyof IamOutputs ? IamOutputs[Name] : object;
}

export async function callEc2<Name extends Ec2Operation>(operation: Name, input: Ec2Input<Name>) {
  const response = await fetch(`${api}/api/ec2/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: 'us-east-1' },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Name extends keyof Ec2Outputs ? Ec2Outputs[Name] : object;
}

/** Any operation of the newer services. The caller says what it expects back. */
export async function call<Output = object>(service: string, operation: string, input: object) {
  const response = await fetch(`${api}/api/${service}/${operation}`, {
    method: 'POST',
    headers: { origin: api, [regionHeader]: 'us-east-1' },
    body: JSON.stringify(input),
  });
  return (await response.json()) as Output;
}

/** Removes the tables, queues and topics of a test. */
async function removeMessaging(prefix: string) {
  const { TableNames = [] } = await call<DynamodbOutputs['ListTables']>(
    'dynamodb',
    'ListTables',
    {},
  );
  for (const TableName of TableNames) {
    if (TableName.startsWith(prefix)) {
      await call('dynamodb', 'UpdateTable', { TableName, DeletionProtectionEnabled: false });
      await call('dynamodb', 'DeleteTable', { TableName });
    }
  }
  const { QueueUrls = [] } = await call<SqsOutputs['ListQueues']>('sqs', 'ListQueues', {
    QueueNamePrefix: prefix,
  });
  for (const QueueUrl of QueueUrls) await call('sqs', 'DeleteQueue', { QueueUrl });
  const { Topics = [] } = await call<SnsOutputs['ListTopics']>('sns', 'ListTopics', {});
  for (const { TopicArn } of Topics) {
    if (TopicArn.includes(`:${prefix}`)) await call('sns', 'DeleteTopic', { TopicArn });
  }
}

/** Removes the APIs, stacks, databases and snapshots of a test. */
async function removeApisAndStacks(prefix: string) {
  const { items = [] } = await call<ApigatewayOutputs['GetRestApis']>('apigateway', 'GetRestApis', {
    limit: 500,
  });
  for (const { id, name } of items) {
    if (name.startsWith(prefix)) await call('apigateway', 'DeleteRestApi', { restApiId: id });
  }
  const { Items = [] } = await call<Apigatewayv2Outputs['GetApis']>('apigatewayv2', 'GetApis', {});
  for (const { ApiId, Name } of Items) {
    if (Name.startsWith(prefix)) await call('apigatewayv2', 'DeleteApi', { ApiId });
  }
  const { Stacks = [] } = await call<CloudformationOutputs['DescribeStacks']>(
    'cloudformation',
    'DescribeStacks',
    {},
  );
  for (const { StackName } of Stacks) {
    if (!StackName.startsWith(prefix)) continue;
    const input = { StackName, EnableTerminationProtection: false };
    await call('cloudformation', 'UpdateTerminationProtection', input);
    await call('cloudformation', 'DeleteStack', { StackName });
  }
  const databases = await call<RdsOutputs['DescribeDBInstances']>('rds', 'DescribeDBInstances', {});
  for (const { DBInstanceIdentifier } of databases.DBInstances ?? []) {
    if (!DBInstanceIdentifier.startsWith(prefix)) continue;
    await call('rds', 'DeleteDBInstance', { DBInstanceIdentifier, SkipFinalSnapshot: true });
  }
  const { DBSnapshots = [] } = await call<RdsOutputs['DescribeDBSnapshots']>(
    'rds',
    'DescribeDBSnapshots',
    {},
  );
  for (const { DBSnapshotIdentifier } of DBSnapshots) {
    if (DBSnapshotIdentifier.startsWith(prefix))
      await call('rds', 'DeleteDBSnapshot', { DBSnapshotIdentifier });
  }
}

/** Removes the functions, log groups and alarms of a test. Their roles go with the IAM ones. */
async function removeFunctions(prefix: string) {
  const { Functions = [] } = await call<LambdaOutputs['ListFunctions']>(
    'lambda',
    'ListFunctions',
    {},
  );
  const mappings = await call<LambdaOutputs['ListEventSourceMappings']>(
    'lambda',
    'ListEventSourceMappings',
    {},
  );
  for (const { UUID, FunctionArn = '' } of mappings.EventSourceMappings ?? []) {
    if (FunctionArn.includes(`:${prefix}`))
      await call('lambda', 'DeleteEventSourceMapping', { UUID });
  }
  for (const { FunctionName } of Functions) {
    if (FunctionName.startsWith(prefix)) await call('lambda', 'DeleteFunction', { FunctionName });
  }
  for (const logGroupNamePrefix of [prefix, `/aws/lambda/${prefix}`]) {
    const input = { logGroupNamePrefix };
    const { logGroups = [] } = await call<LogsOutputs['DescribeLogGroups']>(
      'logs',
      'DescribeLogGroups',
      input,
    );
    for (const { logGroupName } of logGroups)
      await call('logs', 'DeleteLogGroup', { logGroupName });
  }
  const { MetricAlarms = [] } = await call<CloudwatchOutputs['DescribeAlarms']>(
    'cloudwatch',
    'DescribeAlarms',
    {},
  );
  const AlarmNames = MetricAlarms.map(({ AlarmName }) => AlarmName).filter((name) =>
    name.startsWith(prefix),
  );
  if (AlarmNames.length) await call('cloudwatch', 'DeleteAlarms', { AlarmNames });
  await removeIam(prefix);
}

/** Removes the scaling groups, load balancers, target groups and launch templates of a test. */
async function removeScaling(prefix: string) {
  const mine = (name: string) => name.startsWith(prefix);
  const groups = () =>
    call<AutoscalingOutputs['DescribeAutoScalingGroups']>(
      'autoscaling',
      'DescribeAutoScalingGroups',
      {},
    ).then(({ AutoScalingGroups = [] }) =>
      AutoScalingGroups.filter((group) => mine(group.AutoScalingGroupName)),
    );
  for (const { AutoScalingGroupName } of await groups()) {
    const input = { AutoScalingGroupName, ForceDelete: true };
    await call('autoscaling', 'DeleteAutoScalingGroup', input);
  }
  const balancers = await call<ElbOutputs['DescribeLoadBalancers']>(
    'elbv2',
    'DescribeLoadBalancers',
    {},
  );
  for (const { LoadBalancerArn, LoadBalancerName } of balancers.LoadBalancers ?? []) {
    if (mine(LoadBalancerName)) await call('elbv2', 'DeleteLoadBalancer', { LoadBalancerArn });
  }
  const targets = await call<ElbOutputs['DescribeTargetGroups']>(
    'elbv2',
    'DescribeTargetGroups',
    {},
  );
  for (const { TargetGroupArn, TargetGroupName } of targets.TargetGroups ?? []) {
    if (mine(TargetGroupName)) await call('elbv2', 'DeleteTargetGroup', { TargetGroupArn });
  }
  const { LaunchTemplates = [] } = await callEc2('DescribeLaunchTemplates', {});
  for (const { LaunchTemplateId, LaunchTemplateName } of LaunchTemplates) {
    if (mine(LaunchTemplateName)) await callEc2('DeleteLaunchTemplate', { LaunchTemplateId });
  }
  await expect.poll(async () => (await groups()).length, { timeout: 20_000 }).toBe(0);
}

/** Deletes the VPCs, detached gateways and addresses whose name begins with the test's own name. */
async function removeVpcs(prefix: string) {
  const named = { Filters: [{ Name: 'tag:Name', Values: [`${prefix}*`] }] };
  const { Vpcs = [] } = await callEc2('DescribeVpcs', named);
  for (const { VpcId } of Vpcs) {
    const Filters = [{ Name: 'vpc-id', Values: [VpcId] }];
    const { NatGateways = [] } = await callEc2('DescribeNatGateways', { Filter: Filters });
    for (const { NatGatewayId } of NatGateways) await callEc2('DeleteNatGateway', { NatGatewayId });
    const { InternetGateways = [] } = await callEc2('DescribeInternetGateways', {
      Filters: [{ Name: 'attachment.vpc-id', Values: [VpcId] }],
    });
    for (const { InternetGatewayId } of InternetGateways) {
      await callEc2('DetachInternetGateway', { InternetGatewayId, VpcId });
      await callEc2('DeleteInternetGateway', { InternetGatewayId });
    }
    // Floci never lets go of a network ACL whose subnet was deleted first.
    const { NetworkAcls = [] } = await callEc2('DescribeNetworkAcls', { Filters });
    const fallback = NetworkAcls.find(({ IsDefault }) => IsDefault);
    for (const { IsDefault, Associations = [] } of NetworkAcls) {
      for (const { NetworkAclAssociationId } of IsDefault ? [] : Associations) {
        await callEc2('ReplaceNetworkAclAssociation', {
          AssociationId: NetworkAclAssociationId,
          NetworkAclId: fallback!.NetworkAclId,
        });
      }
    }
    const { Subnets = [] } = await callEc2('DescribeSubnets', { Filters });
    for (const { SubnetId } of Subnets) await callEc2('DeleteSubnet', { SubnetId });
    const { RouteTables = [] } = await callEc2('DescribeRouteTables', { Filters });
    for (const { RouteTableId, Associations } of RouteTables) {
      if (!Associations?.some(({ Main }) => Main))
        await callEc2('DeleteRouteTable', { RouteTableId });
    }
    for (const { NetworkAclId, IsDefault } of NetworkAcls) {
      if (!IsDefault) await callEc2('DeleteNetworkAcl', { NetworkAclId });
    }
    const { SecurityGroups = [] } = await callEc2('DescribeSecurityGroups', { Filters });
    for (const { GroupId } of SecurityGroups) {
      const rules = await callEc2('DescribeSecurityGroupRules', {
        Filters: [{ Name: 'group-id', Values: [GroupId] }],
      });
      const ids = (rules.SecurityGroupRules ?? [])
        .filter(({ IsEgress }) => !IsEgress)
        .map((rule) => rule.SecurityGroupRuleId);
      if (ids.length) {
        await callEc2('RevokeSecurityGroupIngress', { GroupId, SecurityGroupRuleIds: ids });
      }
    }
    for (const { GroupId, GroupName } of SecurityGroups) {
      if (GroupName !== 'default') await callEc2('DeleteSecurityGroup', { GroupId });
    }
    await callEc2('DeleteVpc', { VpcId });
  }
  const { InternetGateways = [] } = await callEc2('DescribeInternetGateways', named);
  for (const { InternetGatewayId } of InternetGateways) {
    await callEc2('DeleteInternetGateway', { InternetGatewayId });
  }
  const { Addresses = [] } = await callEc2('DescribeAddresses', named);
  for (const { AllocationId } of Addresses) await callEc2('ReleaseAddress', { AllocationId });
}

/** Removes instances, volumes, snapshots, images and key pairs named after the test. */
async function removeEc2(prefix: string) {
  const named = { Filters: [{ Name: 'tag:Name', Values: [`${prefix}*`] }] };
  const { Reservations = [] } = await callEc2('DescribeInstances', named);
  const instances = Reservations.flatMap(({ Instances = [] }) => Instances);
  const InstanceIds = instances.map(({ InstanceId }) => InstanceId);
  if (InstanceIds.length) await callEc2('TerminateInstances', { InstanceIds });
  const { Images = [] } = await callEc2('DescribeImages', { Owners: ['self'] });
  for (const { ImageId, Name } of Images) {
    if (Name?.startsWith(prefix)) await callEc2('DeregisterImage', { ImageId });
  }
  // Floci ignores a filter by tag here, and other tests run at the same time.
  const { Snapshots = [] } = await callEc2('DescribeSnapshots', { OwnerIds: ['self'] });
  for (const { SnapshotId, Tags } of Snapshots) {
    if (Tags?.some(({ Key, Value }) => Key === 'Name' && Value.startsWith(prefix))) {
      await callEc2('DeleteSnapshot', { SnapshotId });
    }
  }
  await expect
    .poll(
      async () => {
        const { Volumes = [] } = await callEc2('DescribeVolumes', named);
        for (const { VolumeId } of Volumes) await callEc2('DeleteVolume', { VolumeId });
        // The group the launch page made can go once its instance is gone.
        for (const { GroupId, GroupName } of instances.flatMap((one) => one.SecurityGroups ?? [])) {
          if (GroupName.startsWith('launch-wizard-')) {
            await callEc2('DeleteSecurityGroup', { GroupId });
          }
        }
        return Volumes.length;
      },
      { timeout: 40_000, intervals: [1000] },
    )
    .toBe(0);
  const { KeyPairs = [] } = await callEc2('DescribeKeyPairs', {});
  for (const { KeyPairId, KeyName } of KeyPairs) {
    if (KeyName.startsWith(prefix)) await callEc2('DeleteKeyPair', { KeyPairId });
  }
}

/** Deletes every user, group, role and policy whose name begins with the test's own name. */
async function removeIam(prefix: string) {
  const mine = (name: string) => name.startsWith(prefix);
  const { Users = [] } = await callIam('ListUsers', {});
  for (const { UserName } of Users.filter((user) => mine(user.UserName))) {
    const keys = await callIam('ListAccessKeys', { UserName });
    for (const { AccessKeyId } of keys.AccessKeyMetadata ?? []) {
      await callIam('DeleteAccessKey', { UserName, AccessKeyId });
    }
    const groups = await callIam('ListGroupsForUser', { UserName });
    for (const { GroupName } of groups.Groups ?? []) {
      await callIam('RemoveUserFromGroup', { GroupName, UserName });
    }
    await removePolicies('User', { UserName });
    await callIam('DeleteUser', { UserName });
  }
  const { Groups = [] } = await callIam('ListGroups', {});
  for (const { GroupName } of Groups.filter((group) => mine(group.GroupName))) {
    await removePolicies('Group', { GroupName });
    await callIam('DeleteGroup', { GroupName });
  }
  const { Roles = [] } = await callIam('ListRoles', {});
  for (const { RoleName } of Roles.filter((role) => mine(role.RoleName))) {
    await removePolicies('Role', { RoleName });
    await callIam('DeleteRole', { RoleName });
  }
  const { Policies = [] } = await callIam('ListPolicies', { Scope: 'Local' });
  for (const { Arn: PolicyArn } of Policies.filter((policy) => mine(policy.PolicyName))) {
    const { Versions = [] } = await callIam('ListPolicyVersions', { PolicyArn });
    for (const { VersionId, IsDefaultVersion } of Versions) {
      if (!IsDefaultVersion) await callIam('DeletePolicyVersion', { PolicyArn, VersionId });
    }
    await callIam('DeletePolicy', { PolicyArn });
  }
}

async function removePolicies(kind: 'User' | 'Group' | 'Role', who: object) {
  const attached = await callIam(`ListAttached${kind}Policies`, who as never);
  for (const { PolicyArn } of attached.AttachedPolicies ?? []) {
    await callIam(`Detach${kind}Policy`, { ...who, PolicyArn } as never);
  }
  const inline = await callIam(`List${kind}Policies`, who as never);
  for (const PolicyName of inline.PolicyNames ?? []) {
    await callIam(`Delete${kind}Policy`, { ...who, PolicyName } as never);
  }
}

export async function putFile(bucket: string, key: string, text = 'x') {
  const query = new URLSearchParams({ region: 'us-east-1', bucket, key });
  const response = await fetch(`${api}/api/s3/objects/upload?${query}`, {
    method: 'POST',
    headers: { origin: api, 'content-type': 'text/plain' },
    body: text,
  });
  expect(response.status).toBe(200);
}

async function removeBucket(Bucket: string, region: string) {
  for (;;) {
    const { Versions = [], DeleteMarkers = [] } = await callS3(
      'ListObjectVersions',
      { Bucket },
      region,
    );
    const Objects = [...Versions, ...DeleteMarkers].map(({ Key, VersionId }) => ({
      Key: Key!,
      ...(VersionId && { VersionId }),
    }));
    if (!Objects.length) break;
    await callS3('DeleteObjects', { Bucket, Delete: { Objects: Objects.slice(0, 1000) } }, region);
  }
  await callS3('DeleteBucket', { Bucket }, region);
}

/** Names are unique for each test. What was made under them is removed even when the test fails. */
export const test = base.extend<{
  bucketName: string;
  bucket: string;
  iamName: string;
  vpcName: string;
  ec2Name: string;
  scalingName: string;
  functionName: string;
}>({
  // eslint-disable-next-line no-empty-pattern
  vpcName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID().slice(0, 8)}`;
    await use(name);
    await removeVpcs(name);
  },
  // eslint-disable-next-line no-empty-pattern
  functionName: async ({}, use) => {
    const name = `e2e-${randomUUID().slice(0, 8)}`;
    await use(name);
    await removeFunctions(name);
    await removeMessaging(name);
    await removeApisAndStacks(name);
  },
  scalingName: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const name = `e2e-${randomUUID().slice(0, 8)}`;
      await use(name);
      await removeScaling(name);
    },
    { timeout: 60_000 },
  ],
  ec2Name: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const name = `awsome-e2e-${randomUUID().slice(0, 8)}`;
      await use(name);
      await removeEc2(name);
    },
    { timeout: 60_000 },
  ],
  // eslint-disable-next-line no-empty-pattern
  iamName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID().slice(0, 8)}`;
    await use(name);
    await removeIam(name);
  },
  // eslint-disable-next-line no-empty-pattern
  bucketName: async ({}, use) => {
    const name = `awsome-e2e-${randomUUID()}`;
    await use(name);
    const { Buckets = [] } = await callS3('ListBuckets', { Prefix: name });
    for (const { Name, BucketRegion } of Buckets) await removeBucket(Name!, BucketRegion!);
  },
  /** The same, already created in us-east-1. */
  bucket: async ({ bucketName }, use) => {
    await callS3('CreateBucket', { Bucket: bucketName });
    await use(bucketName);
  },
});

export async function expectAccessible(page: Page) {
  // A button that is fading to its color has too little contrast for a moment. Spinners never end.
  await page.evaluate(async () => {
    const ending = document
      .getAnimations()
      .filter(({ effect }) => effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(ending.map(({ finished }) => finished));
  });
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const problems = violations.flatMap(({ id, nodes }) =>
    nodes.map(({ target, failureSummary }) => `${id}: ${String(target)} ${failureSummary}`),
  );
  expect(problems).toEqual([]);
}

export const row = (page: Page, name: string) => page.getByRole('row', { name: new RegExp(name) });

/** Replaces the text of a code editor. */
export async function writeCode(page: Page, label: string, text: string) {
  const editor = page.getByRole('textbox', { name: label, exact: true });
  await editor.click();
  await page.keyboard.press('ControlOrMeta+A');
  await page.keyboard.press('Delete');
  // Pasting avoids the editor adding closing brackets while it is typed.
  await editor.evaluate((element, value) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData('text/plain', value);
    element.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true }));
  }, text);
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
/** Chooses a row by its name, whether the table allows one or several. */
export const choose = (page: Page, name: string) => {
  const options = { name: `Select ${name}`, exact: true };
  return page.getByRole('checkbox', options).or(page.getByRole('radio', options));
};
export const confirm = (page: Page, name: string) =>
  page.getByRole('dialog').getByRole('button', { name, exact: true }).click();
export const tab = (page: Page, name: string) => page.getByRole('tab', { name }).click();
/** Chooses an entry of a menu button. */
export async function menu(page: Page, name: string, item: string) {
  await button(page, name).first().click();
  await page.getByRole('menuitem', { name: item, exact: true }).click();
}
/** Chooses options of a select, which stays open when it takes several. */
export async function pick(page: Page, label: string | RegExp, ...options: (string | RegExp)[]) {
  await page.getByRole('button', { name: label }).click();
  for (const name of options) await page.getByRole('option', { name }).first().click();
  await page.keyboard.press('Escape');
}
/** Types what a deletion asks for, and confirms. */
export async function confirmDeletion(page: Page, name: string, singular: string) {
  await page.getByLabel(/To confirm deletion/).fill(name);
  await confirm(page, `Delete ${singular}`);
}
