import { ec2Ids } from './ec2.ts';
import { tagSet, type Tag } from './tags.ts';
import { z } from './zod.ts';

const arn = (kind: string, what: string) =>
  z
    .string()
    .regex(
      new RegExp(`^arn:[\\w-]+:elasticloadbalancing:[\\w-]+:\\d{12}:${kind}/`),
      `Choose ${what}.`,
    );
const LoadBalancerArn = arn('loadbalancer', 'a load balancer');
const ListenerArn = arn('listener', 'a listener');
const RuleArn = arn('listener-rule', 'a rule');
const TargetGroupArn = arn('targetgroup', 'a target group');

const name = (what: string) =>
  z
    .string()
    .min(1, `Enter a name for the ${what}.`)
    .max(32, 'The name must be at most 32 characters.')
    .regex(/^[a-zA-Z0-9-]+$/, 'The name can contain only letters, numbers and hyphens.')
    .regex(/^(?!-).*(?<!-)$/, 'The name must not begin or end with a hyphen.')
    .refine((text) => !text.startsWith('internal-'), 'The name must not begin with "internal-".');
const Port = z
  .int('Enter a port.')
  .min(1, 'The port must be at least 1.')
  .max(65_535, 'The port must be at most 65535.');
const range = (what: string, min: number, max: number) => {
  const message = `The ${what} must be between ${min} and ${max}.`;
  return z.int(message).min(min, message).max(max, message);
};
const page = { Marker: z.string().min(1).optional() };

/** Exactly what each kind of action needs. */
const action = z.discriminatedUnion('Type', [
  z.strictObject({ Type: z.literal('forward'), TargetGroupArn }),
  z.strictObject({
    Type: z.literal('redirect'),
    RedirectConfig: z.strictObject({
      Protocol: z.enum(['#{protocol}', 'HTTP', 'HTTPS']),
      Host: z.string().min(1, 'Enter a host.').max(128),
      Port: z.string().regex(/^(#\{port\}|\d{1,5})$/, 'Enter a port, or #{port}.'),
      Path: z.string().regex(/^\//, 'The path must begin with /.').max(128),
      Query: z.string().max(128),
      StatusCode: z.enum(['HTTP_301', 'HTTP_302']),
    }),
  }),
  z.strictObject({
    Type: z.literal('fixed-response'),
    FixedResponseConfig: z.strictObject({
      StatusCode: z.string().regex(/^[245]\d\d$/, 'The response code must be 2XX, 4XX or 5XX.'),
      ContentType: z.enum([
        'text/plain',
        'text/css',
        'text/html',
        'application/javascript',
        'application/json',
      ]),
      MessageBody: z.string().max(1024, 'The response body must be at most 1,024 characters.'),
    }),
  }),
]);
const actions = z.array(action).length(1);

const values = z
  .array(z.string().min(1, 'Every condition needs a value.').max(128))
  .min(1, 'Every condition needs a value.')
  .max(5);
/** Not source-ip: in Floci 2.8.0 such a rule applies to every request. */
const condition = z.discriminatedUnion('Field', [
  z.strictObject({
    Field: z.literal('path-pattern'),
    PathPatternConfig: z.strictObject({
      Values: z.array(z.string().regex(/^\//, 'A path must begin with /.').max(128)).min(1).max(5),
    }),
  }),
  z.strictObject({
    Field: z.literal('host-header'),
    HostHeaderConfig: z.strictObject({ Values: values }),
  }),
  z.strictObject({
    Field: z.literal('http-request-method'),
    HttpRequestMethodConfig: z.strictObject({
      Values: z
        .array(z.string().regex(/^[A-Z_-]{1,40}$/, 'Write a method in capital letters, like GET.'))
        .min(1)
        .max(5),
    }),
  }),
  z.strictObject({
    Field: z.literal('http-header'),
    HttpHeaderConfig: z.strictObject({
      HttpHeaderName: z.string().min(1, 'Enter the name of the header.').max(40),
      Values: values,
    }),
  }),
  z.strictObject({
    Field: z.literal('query-string'),
    QueryStringConfig: z.strictObject({
      Values: z
        .array(z.strictObject({ Key: z.string().optional(), Value: z.string().min(1).max(128) }))
        .min(1)
        .max(5),
    }),
  }),
]);

const healthCheck = {
  HealthCheckProtocol: z.enum(['HTTP', 'HTTPS']),
  HealthCheckPort: z
    .string()
    .regex(/^(traffic-port|\d{1,5})$/, 'Enter a port, or traffic-port.')
    .optional(),
  HealthCheckPath: z
    .string()
    .regex(/^\//, 'The health check path must begin with /.')
    .max(1024, 'The health check path must be at most 1,024 characters.'),
  HealthCheckIntervalSeconds: range('interval', 5, 300),
  HealthCheckTimeoutSeconds: range('timeout', 2, 120),
  HealthyThresholdCount: range('healthy threshold', 2, 10),
  UnhealthyThresholdCount: range('unhealthy threshold', 2, 10),
  Matcher: z.strictObject({
    HttpCode: z
      .string()
      .regex(
        /^[2-4]\d\d([,-][2-4]\d\d)*$/,
        'Enter success codes from 200 to 499, such as 200,202 or 200-299.',
      ),
  }),
};
const timeoutFits = (check: {
  HealthCheckTimeoutSeconds: number;
  HealthCheckIntervalSeconds: number;
}) => check.HealthCheckTimeoutSeconds < check.HealthCheckIntervalSeconds;
const timeoutMessage = {
  message: 'The timeout must be shorter than the interval.',
  path: ['HealthCheckTimeoutSeconds'],
};

const Targets = z
  .array(z.strictObject({ Id: ec2Ids.InstanceId, Port: Port.optional() }))
  .min(1, 'Choose at least one instance.')
  .max(100);
const Attributes = z
  .array(z.strictObject({ Key: z.string().min(1).max(256), Value: z.string().max(1024) }))
  .min(1)
  .max(20);
export const elbTags = tagSet(50);
const tagged = z.union(
  [LoadBalancerArn, TargetGroupArn],
  'Choose a load balancer or a target group.',
);

export const elbInputs = {
  DescribeLoadBalancers: z.strictObject(page),
  CreateLoadBalancer: z.strictObject({
    Name: name('load balancer'),
    Type: z.literal('application'),
    Scheme: z.enum(['internet-facing', 'internal']),
    Subnets: z
      .array(ec2Ids.SubnetId)
      .min(2, 'Choose subnets in at least two Availability Zones.')
      .max(20),
    SecurityGroups: z
      .array(ec2Ids.GroupId)
      .min(1, 'Choose at least one security group.')
      .max(5, 'At most 5 security groups.'),
    Tags: elbTags.min(1).optional(),
  }),
  SetSecurityGroups: z.strictObject({
    LoadBalancerArn,
    SecurityGroups: z
      .array(ec2Ids.GroupId)
      .min(1, 'Choose at least one security group.')
      .max(5, 'At most 5 security groups.'),
  }),
  DeleteLoadBalancer: z.strictObject({ LoadBalancerArn }),
  DescribeLoadBalancerAttributes: z.strictObject({ LoadBalancerArn }),
  ModifyLoadBalancerAttributes: z.strictObject({ LoadBalancerArn, Attributes }),

  DescribeListeners: z.strictObject({ LoadBalancerArn, ...page }),
  CreateListener: z.strictObject({
    LoadBalancerArn: LoadBalancerArn.or(z.literal('<load-balancer-arn>')),
    Protocol: z.literal('HTTP'),
    Port,
    DefaultActions: actions,
  }),
  ModifyListener: z.strictObject({ ListenerArn, Port, DefaultActions: actions }),
  DeleteListener: z.strictObject({ ListenerArn }),
  DescribeRules: z.strictObject({ ListenerArn, ...page }),
  CreateRule: z.strictObject({
    ListenerArn,
    Priority: range('priority', 1, 50_000),
    Conditions: z.array(condition).min(1, 'Add at least one condition.').max(5),
    Actions: actions,
  }),
  DeleteRule: z.strictObject({ RuleArn }),

  DescribeTargetGroups: z.strictObject(page),
  CreateTargetGroup: z
    .strictObject({
      Name: name('target group'),
      TargetType: z.literal('instance'),
      Protocol: z.enum(['HTTP', 'HTTPS']),
      Port,
      VpcId: ec2Ids.VpcId,
      ...healthCheck,
      Tags: elbTags.min(1).optional(),
    })
    .refine(timeoutFits, timeoutMessage),
  ModifyTargetGroup: z
    .strictObject({ TargetGroupArn, ...healthCheck })
    .refine(timeoutFits, timeoutMessage),
  DeleteTargetGroup: z.strictObject({ TargetGroupArn }),
  DescribeTargetGroupAttributes: z.strictObject({ TargetGroupArn }),
  ModifyTargetGroupAttributes: z.strictObject({ TargetGroupArn, Attributes }),
  DescribeTargetHealth: z.strictObject({ TargetGroupArn }),
  RegisterTargets: z.strictObject({ TargetGroupArn, Targets }),
  DeregisterTargets: z.strictObject({ TargetGroupArn, Targets }),

  DescribeTags: z.strictObject({ ResourceArns: z.array(tagged).min(1).max(20) }),
  AddTags: z.strictObject({ ResourceArns: z.array(tagged).length(1), Tags: elbTags.min(1) }),
  RemoveTags: z.strictObject({
    ResourceArns: z.array(tagged).length(1),
    TagKeys: z.array(z.string().min(1).max(128)).min(1).max(50),
  }),
};
export type ElbOperation = keyof typeof elbInputs;
export type ElbInput<Name extends ElbOperation> = z.input<(typeof elbInputs)[Name]>;
export type ElbAction = z.input<typeof action>;
export type ElbCondition = z.input<typeof condition>;

export interface LoadBalancer {
  LoadBalancerArn: string;
  LoadBalancerName: string;
  DNSName: string;
  Type: string;
  Scheme?: string;
  VpcId?: string;
  State?: { Code: string; Reason?: string };
  AvailabilityZones?: { ZoneName: string; SubnetId?: string }[];
  SecurityGroups?: string[];
  CreatedTime?: string;
}
export interface Listener {
  ListenerArn: string;
  Protocol: string;
  Port: number;
  DefaultActions: ElbAction[];
}
export interface ListenerRule {
  RuleArn: string;
  /** "default" for the one that answers when no other rule does. */
  Priority: string;
  IsDefault: boolean;
  Conditions?: (ElbCondition | { Field: string; Values?: string[] })[];
  Actions: ElbAction[];
}
export interface TargetGroup {
  TargetGroupArn: string;
  TargetGroupName: string;
  Protocol?: string;
  Port?: number;
  VpcId?: string;
  TargetType: string;
  LoadBalancerArns?: string[];
  HealthCheckProtocol?: 'HTTP' | 'HTTPS';
  HealthCheckPort?: string;
  HealthCheckPath?: string;
  HealthCheckIntervalSeconds?: number;
  HealthCheckTimeoutSeconds?: number;
  HealthyThresholdCount?: number;
  UnhealthyThresholdCount?: number;
  Matcher?: { HttpCode?: string };
}
export interface TargetHealth {
  Target: { Id: string; Port?: number };
  HealthCheckPort?: string;
  TargetHealth: { State: string; Reason?: string; Description?: string };
}
interface Attributed {
  Attributes?: { Key: string; Value: string }[];
}
export interface ElbOutputs {
  DescribeLoadBalancers: { LoadBalancers?: LoadBalancer[] };
  CreateLoadBalancer: { LoadBalancers: LoadBalancer[] };
  DescribeLoadBalancerAttributes: Attributed;
  DescribeListeners: { Listeners?: Listener[] };
  CreateListener: { Listeners: Listener[] };
  DescribeRules: { Rules?: ListenerRule[] };
  CreateRule: { Rules: ListenerRule[] };
  DescribeTargetGroups: { TargetGroups?: TargetGroup[] };
  CreateTargetGroup: { TargetGroups: TargetGroup[] };
  DescribeTargetGroupAttributes: Attributed;
  DescribeTargetHealth: { TargetHealthDescriptions?: TargetHealth[] };
  DescribeTags: { TagDescriptions?: { ResourceArn: string; Tags?: Tag[] }[] };
}
