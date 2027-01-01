import {
  autoscalingInputs,
  ec2Inputs,
  elbInputs,
  toBase64,
  type AutoscalingOutputs,
  type Ec2Outputs,
  type ElbOutputs,
} from '@awsome/shared';
import { expect, test } from 'vitest';
import { testClient, uniqueName, useCleanup } from '../testClient.ts';

const ec2 = testClient<Ec2Outputs>()('ec2', ec2Inputs);
const elb = testClient<ElbOutputs>()('elbv2', elbInputs);
const scaling = testClient<AutoscalingOutputs>()('autoscaling', autoscalingInputs);
const cleanup = useCleanup();

/** Two subnets of the default VPC in different zones, and its default security group. */
async function network() {
  const { Subnets } = await ec2.ok('DescribeSubnets', {
    Filters: [{ Name: 'default-for-az', Values: ['true'] }],
  });
  const VpcId = Subnets![0]!.VpcId;
  const { SecurityGroups } = await ec2.ok('DescribeSecurityGroups', {
    Filters: [
      { Name: 'vpc-id', Values: [VpcId] },
      { Name: 'group-name', Values: ['default'] },
    ],
  });
  const mine = Subnets!.filter((subnet) => subnet.VpcId === VpcId).slice(0, 2);
  return { VpcId, subnets: mine.map((one) => one.SubnetId), group: SecurityGroups![0]!.GroupId };
}
const healthCheck = {
  HealthCheckProtocol: 'HTTP',
  HealthCheckPath: '/',
  HealthCheckIntervalSeconds: 5,
  HealthCheckTimeoutSeconds: 2,
  HealthyThresholdCount: 2,
  UnhealthyThresholdCount: 2,
  Matcher: { HttpCode: '200' },
} as const;

/** Answers every connection. Alpine has no web server, but its nc can run a script for each one. */
const webServer = toBase64(`#!/bin/sh
cat > /srv.sh <<'END'
#!/bin/sh
read line
printf 'HTTP/1.1 200 OK\\r\\nContent-Length: 14\\r\\nConnection: close\\r\\n\\r\\nfrom-instance\\n'
END
chmod +x /srv.sh
nc -lk -p 80 -e /srv.sh > /dev/null 2>&1 &
`);

test('load balancers, listeners, rules, target groups, attributes and tags', async () => {
  const name = uniqueName();
  const { VpcId, subnets, group } = await network();
  const tooFew = await elb.refusal('CreateLoadBalancer', {
    Name: name,
    Type: 'application',
    Scheme: 'internal',
    Subnets: subnets.slice(0, 1),
    SecurityGroups: [group],
  });
  expect(tooFew.message).toContain('at least two');
  const { LoadBalancers } = await elb.ok('CreateLoadBalancer', {
    Name: name,
    Type: 'application',
    Scheme: 'internal',
    Subnets: subnets,
    SecurityGroups: [group],
    Tags: [{ Key: 'a', Value: '1' }],
  });
  const { LoadBalancerArn } = LoadBalancers[0]!;
  cleanup(() => elb.ok('DeleteLoadBalancer', { LoadBalancerArn }));
  expect(LoadBalancers[0]).toMatchObject({ Scheme: 'internal', SecurityGroups: [group] });
  await elb.ok('SetSecurityGroups', { LoadBalancerArn, SecurityGroups: [group] });

  const { TargetGroups } = await elb.ok('CreateTargetGroup', {
    Name: name,
    TargetType: 'instance',
    Protocol: 'HTTP',
    Port: 80,
    VpcId,
    ...healthCheck,
  });
  const { TargetGroupArn } = TargetGroups[0]!;
  await elb.ok('ModifyTargetGroup', { TargetGroupArn, ...healthCheck, HealthCheckPath: '/up' });
  const groups = await elb.ok('DescribeTargetGroups', {});
  expect(groups.TargetGroups!.find((one) => one.TargetGroupArn === TargetGroupArn)).toMatchObject({
    HealthCheckPath: '/up',
    HealthCheckIntervalSeconds: 5,
  });

  const { Listeners } = await elb.ok('CreateListener', {
    LoadBalancerArn,
    Protocol: 'HTTP',
    Port: 8085,
    DefaultActions: [{ Type: 'forward', TargetGroupArn }],
  });
  const { ListenerArn } = Listeners[0]!;
  const inUse = await elb.refusal('DeleteTargetGroup', { TargetGroupArn });
  expect(inUse.code).toContain('ResourceInUse');
  const fixed = (MessageBody: string) => ({
    Type: 'fixed-response' as const,
    FixedResponseConfig: { StatusCode: '200', ContentType: 'text/plain' as const, MessageBody },
  });
  await elb.ok('ModifyListener', { ListenerArn, Port: 8085, DefaultActions: [fixed('default')] });
  const conditions = [
    { Field: 'path-pattern', PathPatternConfig: { Values: ['/a/*'] } },
    { Field: 'host-header', HostHeaderConfig: { Values: ['shop.test'] } },
    { Field: 'http-request-method', HttpRequestMethodConfig: { Values: ['PUT'] } },
    { Field: 'http-header', HttpHeaderConfig: { HttpHeaderName: 'x-beta', Values: ['yes'] } },
    { Field: 'query-string', QueryStringConfig: { Values: [{ Key: 'v', Value: '2' }] } },
  ] as const;
  for (const [index, condition] of conditions.entries()) {
    await elb.ok('CreateRule', {
      ListenerArn,
      Priority: index + 1,
      Conditions: [condition] as never,
      Actions: [fixed(condition.Field)],
    });
  }
  await elb.ok('CreateRule', {
    ListenerArn,
    Priority: 50,
    Conditions: [{ Field: 'path-pattern', PathPatternConfig: { Values: ['/old'] } }],
    Actions: [
      {
        Type: 'redirect',
        RedirectConfig: {
          Protocol: '#{protocol}',
          Host: '#{host}',
          Port: '#{port}',
          Path: '/new',
          Query: '#{query}',
          StatusCode: 'HTTP_301',
        },
      },
    ],
  });
  // The load balancer really answers on this computer, and every rule does what it says.
  const get = async (path: string, init: RequestInit = {}) => {
    const response = await fetch(`http://localhost:8085${path}`, { redirect: 'manual', ...init });
    return response.headers.get('location') ?? (await response.text());
  };
  await expect.poll(() => get('/').catch(() => ''), { timeout: 10_000 }).toBe('default');
  expect(await get('/a/b')).toBe('path-pattern');
  expect(await get('/', { method: 'PUT' })).toBe('http-request-method');
  expect(await get('/', { headers: { 'x-beta': 'yes' } })).toBe('http-header');
  expect(await get('/?v=2')).toBe('query-string');
  expect(await get('/old')).toContain('/new');
  const { Rules } = await elb.ok('DescribeRules', { ListenerArn });
  expect(Rules).toHaveLength(7);
  await elb.ok('DeleteRule', {
    RuleArn: Rules!.find(({ Priority }) => Priority === '50')!.RuleArn,
  });

  const attribute = { Key: 'idle_timeout.timeout_seconds', Value: '90' };
  await elb.ok('ModifyLoadBalancerAttributes', { LoadBalancerArn, Attributes: [attribute] });
  const { Attributes } = await elb.ok('DescribeLoadBalancerAttributes', { LoadBalancerArn });
  expect(Attributes).toContainEqual(attribute);
  const delay = { Key: 'deregistration_delay.timeout_seconds', Value: '10' };
  await elb.ok('ModifyTargetGroupAttributes', { TargetGroupArn, Attributes: [delay] });
  const own = await elb.ok('DescribeTargetGroupAttributes', { TargetGroupArn });
  expect(own.Attributes).toContainEqual(delay);

  const ResourceArns = [LoadBalancerArn];
  await elb.ok('AddTags', { ResourceArns, Tags: [{ Key: 'b', Value: '2' }] });
  await elb.ok('RemoveTags', { ResourceArns, TagKeys: ['a'] });
  const { TagDescriptions } = await elb.ok('DescribeTags', { ResourceArns });
  expect(TagDescriptions![0]!.Tags).toEqual([{ Key: 'b', Value: '2' }]);

  await elb.ok('DeleteListener', { ListenerArn });
  expect((await elb.ok('DescribeListeners', { LoadBalancerArn })).Listeners ?? []).toEqual([]);
  await elb.ok('DeleteTargetGroup', { TargetGroupArn });
});

test(
  'an Auto Scaling group runs instances behind a load balancer',
  { timeout: 210_000 },
  async () => {
    const name = uniqueName();
    const { VpcId, subnets, group } = await network();
    const data = {
      ImageId: 'ami-alpine',
      InstanceType: 't3.micro',
      SecurityGroupIds: [group],
      UserData: webServer,
    };
    const { LaunchTemplate } = await ec2.ok('CreateLaunchTemplate', {
      LaunchTemplateName: name,
      VersionDescription: 'first',
      LaunchTemplateData: data,
    });
    const { LaunchTemplateId } = LaunchTemplate;
    cleanup(() => ec2.ok('DeleteLaunchTemplate', { LaunchTemplateId }));
    await ec2.ok('CreateLaunchTemplateVersion', {
      LaunchTemplateId,
      LaunchTemplateData: { ...data, InstanceType: 't3.small' },
    });
    await ec2.ok('ModifyLaunchTemplate', { LaunchTemplateId, DefaultVersion: '2' });
    const versions = await ec2.ok('DescribeLaunchTemplateVersions', { LaunchTemplateId });
    const byNumber = versions.LaunchTemplateVersions!.map((one) => [
      one.VersionNumber,
      one.DefaultVersion,
      one.LaunchTemplateData.InstanceType,
    ]);
    expect(byNumber.sort()).toEqual([
      [1, false, 't3.micro'],
      [2, true, 't3.small'],
    ]);
    const templates = await ec2.ok('DescribeLaunchTemplates', {
      LaunchTemplateIds: [LaunchTemplateId],
    });
    expect(templates.LaunchTemplates).toMatchObject([{ LaunchTemplateName: name }]);

    const { TargetGroups } = await elb.ok('CreateTargetGroup', {
      Name: name,
      TargetType: 'instance',
      Protocol: 'HTTP',
      Port: 80,
      VpcId,
      ...healthCheck,
    });
    const { TargetGroupArn } = TargetGroups[0]!;
    cleanup(() => elb.ok('DeleteTargetGroup', { TargetGroupArn }));
    const { LoadBalancers } = await elb.ok('CreateLoadBalancer', {
      Name: name,
      Type: 'application',
      Scheme: 'internet-facing',
      Subnets: subnets,
      SecurityGroups: [group],
    });
    const { LoadBalancerArn } = LoadBalancers[0]!;
    cleanup(() => elb.ok('DeleteLoadBalancer', { LoadBalancerArn }));
    await elb.ok('CreateListener', {
      LoadBalancerArn,
      Protocol: 'HTTP',
      Port: 8086,
      DefaultActions: [{ Type: 'forward', TargetGroupArn }],
    });

    const common = {
      AutoScalingGroupName: name,
      LaunchTemplate: { LaunchTemplateId, Version: '$Latest' },
      VPCZoneIdentifier: subnets.join(','),
      HealthCheckType: 'ELB' as const,
      HealthCheckGracePeriod: 300,
    };
    const wrong = await scaling.refusal('CreateAutoScalingGroup', {
      ...common,
      MinSize: 2,
      MaxSize: 3,
      DesiredCapacity: 1,
    });
    expect(wrong.message).toContain('must lie between');
    const tag = { ResourceId: name, ResourceType: 'auto-scaling-group' as const };
    await scaling.ok('CreateAutoScalingGroup', {
      ...common,
      MinSize: 0,
      MaxSize: 2,
      DesiredCapacity: 1,
      TargetGroupARNs: [TargetGroupArn],
      Tags: [{ ...tag, Key: 'team', Value: 'web', PropagateAtLaunch: true }],
    });
    const read = async () =>
      (await scaling.ok('DescribeAutoScalingGroups', { AutoScalingGroupNames: [name] }))
        .AutoScalingGroups?.[0];
    const remove = async () => {
      if (await read()) {
        await scaling.ok('DeleteAutoScalingGroup', {
          AutoScalingGroupName: name,
          ForceDelete: true,
        });
      }
    };
    cleanup(remove);
    await expect
      .poll(async () => (await read())?.Instances?.[0]?.LifecycleState, { timeout: 40_000 })
      .toBe('InService');
    expect((await read())!.Instances![0]!.InstanceType).toBe('t3.small');
    await expect
      .poll(
        async () =>
          (await elb.ok('DescribeTargetHealth', { TargetGroupArn })).TargetHealthDescriptions?.[0]
            ?.TargetHealth.State,
        // An instance counts as running before its startup script is done.
        { timeout: 100_000, interval: 1000 },
      )
      .toBe('healthy');
    expect(await (await fetch('http://localhost:8086/')).text()).toBe('from-instance\n');

    const InstanceId = (await read())!.Instances![0]!.InstanceId;
    await elb.ok('DeregisterTargets', { TargetGroupArn, Targets: [{ Id: InstanceId }] });
    await elb.ok('RegisterTargets', { TargetGroupArn, Targets: [{ Id: InstanceId, Port: 80 }] });

    const activities = await scaling.ok('DescribeScalingActivities', {
      AutoScalingGroupName: name,
    });
    expect(activities.Activities![0]!.Description).toContain(InstanceId);
    await scaling.ok('PutScalingPolicy', {
      AutoScalingGroupName: name,
      PolicyName: 'cpu',
      PolicyType: 'TargetTrackingScaling',
      TargetTrackingConfiguration: {
        PredefinedMetricSpecification: { PredefinedMetricType: 'ASGAverageCPUUtilization' },
        TargetValue: 50,
      },
    });
    const policies = () => scaling.ok('DescribePolicies', { AutoScalingGroupName: name });
    expect((await policies()).ScalingPolicies).toMatchObject([
      { PolicyName: 'cpu', TargetTrackingConfiguration: { TargetValue: 50 } },
    ]);
    await scaling.ok('DeletePolicy', { AutoScalingGroupName: name, PolicyName: 'cpu' });
    expect((await policies()).ScalingPolicies ?? []).toEqual([]);
    await scaling.ok('CreateOrUpdateTags', {
      Tags: [{ ...tag, Key: 'stage', Value: 'test', PropagateAtLaunch: false }],
    });
    await scaling.ok('DeleteTags', { Tags: [{ ...tag, Key: 'team' }] });
    expect((await read())!.Tags!.map(({ Key }) => Key)).toEqual(['stage']);

    await scaling.ok('UpdateAutoScalingGroup', {
      ...common,
      MinSize: 0,
      MaxSize: 2,
      DesiredCapacity: 0,
    });
    await expect.poll(async () => (await read())?.Instances ?? [], { timeout: 30_000 }).toEqual([]);
    await remove();
    await expect.poll(read, { timeout: 20_000 }).toBeUndefined();
  },
);
