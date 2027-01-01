import { z } from './zod.ts';
import { tagSet, type Tag } from './tags.ts';

const StackName = z
  .string()
  .min(1, 'Enter a name for the stack.')
  .max(128, 'The name must be at most 128 characters.')
  .regex(
    /^[a-zA-Z][a-zA-Z0-9-]*$/,
    'The name can contain only letters, numbers and hyphens, and starts with a letter.',
  );
/** A name, or the ARN that also finds a deleted stack. */
const stack = z.string().min(1).max(2048);
/** What AWS takes in a request. It reads larger templates only from S3. */
export const maxTemplateBytes = 51_200;
const template = {
  TemplateBody: z
    .string()
    .min(1, 'Enter a template.')
    .refine(
      (text) => new TextEncoder().encode(text).length <= maxTemplateBytes,
      'The template must be at most 51,200 bytes.',
    ),
};
const NextToken = z.string().min(1).optional();
const change = {
  ...template,
  StackName,
  Parameters: z
    .array(
      z.strictObject({
        ParameterKey: z.string().min(1),
        ParameterValue: z.string().optional(),
        UsePreviousValue: z.literal(true).optional(),
      }),
    )
    .max(200)
    .optional(),
  Capabilities: z
    .array(z.enum(['CAPABILITY_IAM', 'CAPABILITY_NAMED_IAM', 'CAPABILITY_AUTO_EXPAND']))
    .optional(),
  Tags: tagSet(50).optional(),
  DisableRollback: z.boolean().optional(),
};

export const cloudformationInputs = {
  DescribeStacks: z.strictObject({ StackName: stack.optional(), NextToken }),
  DescribeStackEvents: z.strictObject({ StackName: stack, NextToken }),
  ListStackResources: z.strictObject({ StackName: stack, NextToken }),
  GetTemplate: z.strictObject({ StackName: stack }),
  GetTemplateSummary: z.strictObject(template),
  CreateStack: z.strictObject({ ...change, EnableTerminationProtection: z.boolean() }),
  UpdateStack: z.strictObject(change),
  DeleteStack: z.strictObject({ StackName: stack }),
  UpdateTerminationProtection: z.strictObject({
    StackName: stack,
    EnableTerminationProtection: z.boolean(),
  }),
};
export type CloudformationInput<Name extends keyof typeof cloudformationInputs> = z.input<
  (typeof cloudformationInputs)[Name]
>;

export interface Stack {
  StackId: string;
  StackName: string;
  StackStatus: string;
  StackStatusReason?: string;
  Description?: string;
  CreationTime?: string;
  LastUpdatedTime?: string;
  EnableTerminationProtection?: boolean;
  DisableRollback?: boolean;
  Parameters?: { ParameterKey: string; ParameterValue?: string }[];
  Outputs?: {
    OutputKey: string;
    OutputValue?: string;
    Description?: string;
    ExportName?: string;
  }[];
  Tags?: Tag[];
}
export interface StackEvent {
  EventId: string;
  Timestamp: string;
  LogicalResourceId?: string;
  PhysicalResourceId?: string;
  ResourceType?: string;
  ResourceStatus?: string;
  ResourceStatusReason?: string;
}
export interface TemplateParameter {
  ParameterKey: string;
  DefaultValue?: string;
  ParameterType?: string;
  NoEcho?: boolean;
  Description?: string;
  ParameterConstraints?: { AllowedValues?: string[] };
}
interface Paged {
  NextToken?: string;
}
export interface CloudformationOutputs {
  DescribeStacks: Paged & { Stacks?: Stack[] };
  DescribeStackEvents: Paged & { StackEvents?: StackEvent[] };
  ListStackResources: Paged & {
    StackResourceSummaries?: {
      LogicalResourceId: string;
      PhysicalResourceId?: string;
      ResourceType: string;
      ResourceStatus: string;
      LastUpdatedTimestamp?: string;
    }[];
  };
  GetTemplate: { TemplateBody?: string };
  GetTemplateSummary: {
    Parameters?: TemplateParameter[];
    ResourceTypes?: string[];
    Description?: string;
    DeclaredTransforms?: string[];
  };
  CreateStack: { StackId: string };
  UpdateStack: { StackId: string };
}
