import { ec2Ids } from './ec2.ts';
import { tag } from './tags.ts';
import { z } from './zod.ts';

const AutoScalingGroupName = z
  .string()
  .min(1, 'Enter a name for the Auto Scaling group.')
  .max(255, 'The name must be at most 255 characters.')
  .regex(/^[\x20-\x7e]+$/, 'The name can contain only ASCII characters.')
  .refine((name) => !name.includes(':'), 'The name must not contain a colon.');
const PolicyName = z
  .string()
  .min(1, 'Enter a name for the scaling policy.')
  .max(255, 'The policy name must be at most 255 characters.');
const count = (what: string) =>
  z
    .int(`Enter the ${what} capacity as a whole number.`)
    .min(0, `The ${what} capacity must be at least 0.`)
    .max(1000, `The ${what} capacity must be at most 1,000.`);
const seconds = z.int('Enter a number of seconds.').min(0, 'Enter a number of seconds.').max(7200);

const size = {
  MinSize: count('minimum'),
  MaxSize: count('maximum'),
  DesiredCapacity: count('desired'),
};
const sizeFits = ({ MinSize, MaxSize, DesiredCapacity }: Record<keyof typeof size, number>) =>
  MinSize <= DesiredCapacity && DesiredCapacity <= MaxSize;
const sizeMessage = {
  message: 'The desired capacity must lie between the minimum and the maximum.',
  path: ['DesiredCapacity'],
};
const launch = {
  LaunchTemplate: z.strictObject({
    LaunchTemplateId: z.string().regex(/^lt-[0-9a-f]{8,17}$/, 'Choose a launch template.'),
    Version: z.string().regex(/^(\$Latest|\$Default|[1-9]\d*)$/, 'Choose a version.'),
  }),
  VPCZoneIdentifier: z
    .string()
    .min(1, 'Choose at least one subnet.')
    .refine(
      (list) => list.split(',').every((one) => ec2Ids.SubnetId.safeParse(one).success),
      'Choose at least one subnet.',
    ),
  HealthCheckType: z.enum(['EC2', 'ELB']),
  HealthCheckGracePeriod: seconds,
};
const groupTag = tag.extend({
  ResourceId: AutoScalingGroupName,
  ResourceType: z.literal('auto-scaling-group'),
  PropagateAtLaunch: z.boolean(),
});
const page = { NextToken: z.string().min(1).optional() };

export const metricTypes = {
  ASGAverageCPUUtilization: 'Average CPU utilization',
  ASGAverageNetworkIn: 'Average network in (bytes)',
  ASGAverageNetworkOut: 'Average network out (bytes)',
} as const;

export const autoscalingInputs = {
  DescribeAutoScalingGroups: z.strictObject({
    AutoScalingGroupNames: z.array(AutoScalingGroupName).max(50).optional(),
    ...page,
  }),
  CreateAutoScalingGroup: z
    .strictObject({
      AutoScalingGroupName,
      ...launch,
      ...size,
      TargetGroupARNs: z.array(z.string().startsWith('arn:')).min(1).max(50).optional(),
      Tags: z.array(groupTag).min(1).max(50).optional(),
    })
    .refine(sizeFits, sizeMessage),
  UpdateAutoScalingGroup: z
    .strictObject({ AutoScalingGroupName, ...launch, ...size })
    .refine(sizeFits, sizeMessage),
  DeleteAutoScalingGroup: z.strictObject({ AutoScalingGroupName, ForceDelete: z.literal(true) }),
  DescribeScalingActivities: z.strictObject({ AutoScalingGroupName, ...page }),
  DescribePolicies: z.strictObject({ AutoScalingGroupName, ...page }),
  PutScalingPolicy: z.strictObject({
    AutoScalingGroupName,
    PolicyName,
    PolicyType: z.literal('TargetTrackingScaling'),
    TargetTrackingConfiguration: z.strictObject({
      PredefinedMetricSpecification: z.strictObject({
        PredefinedMetricType: z.enum(Object.keys(metricTypes) as (keyof typeof metricTypes)[]),
      }),
      TargetValue: z.number('Enter a target value.').positive('The target value must be above 0.'),
      DisableScaleIn: z.boolean().optional(),
    }),
  }),
  DeletePolicy: z.strictObject({ AutoScalingGroupName, PolicyName }),
  CreateOrUpdateTags: z.strictObject({ Tags: z.array(groupTag).min(1).max(50) }),
  DeleteTags: z.strictObject({
    Tags: z
      .array(groupTag.omit({ PropagateAtLaunch: true, Value: true }))
      .min(1)
      .max(50),
  }),
};
export type AutoscalingOperation = keyof typeof autoscalingInputs;
export type AutoscalingInput<Name extends AutoscalingOperation> = z.input<
  (typeof autoscalingInputs)[Name]
>;

export interface AutoScalingGroup {
  AutoScalingGroupName: string;
  AutoScalingGroupARN?: string;
  LaunchTemplate?: { LaunchTemplateId: string; LaunchTemplateName?: string; Version?: string };
  MinSize: number;
  MaxSize: number;
  DesiredCapacity: number;
  AvailabilityZones?: string[];
  VPCZoneIdentifier?: string;
  TargetGroupARNs?: string[];
  HealthCheckType: 'EC2' | 'ELB';
  HealthCheckGracePeriod?: number;
  CreatedTime?: string;
  /** Set while the group is being deleted. */
  Status?: string;
  Instances?: {
    InstanceId: string;
    InstanceType?: string;
    AvailabilityZone: string;
    LifecycleState: string;
    HealthStatus: string;
  }[];
  Tags?: { Key: string; Value: string; PropagateAtLaunch?: boolean }[];
}
export interface ScalingPolicy {
  PolicyName: string;
  PolicyType?: string;
  TargetTrackingConfiguration?: {
    TargetValue: number;
    DisableScaleIn?: boolean;
    PredefinedMetricSpecification?: { PredefinedMetricType: string };
  };
}
export interface ScalingActivity {
  ActivityId: string;
  Description?: string;
  Cause: string;
  StartTime: string;
  EndTime?: string;
  StatusCode: string;
}
interface Paged {
  NextToken?: string;
}
export interface AutoscalingOutputs {
  DescribeAutoScalingGroups: Paged & { AutoScalingGroups?: AutoScalingGroup[] };
  DescribeScalingActivities: Paged & { Activities?: ScalingActivity[] };
  DescribePolicies: Paged & { ScalingPolicies?: ScalingPolicy[] };
}
