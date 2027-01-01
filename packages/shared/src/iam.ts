import { policyProblems, type PolicyKind } from './policy.ts';
import { tag, tagSet, type Tag } from './tags.ts';
import { z } from './zod.ts';

const named = (what: string, max: number) =>
  z
    .string()
    .min(1, `Enter a ${what} name.`)
    .max(max, `The ${what} name must be at most ${max} characters.`)
    .regex(
      /^[\w+=,.@-]+$/,
      `The ${what} name can contain only letters, numbers and these characters: + = , . @ _ -`,
    );
const UserName = named('user', 64);
const GroupName = named('group', 128);
const RoleName = named('role', 64);
const PolicyName = named('policy', 128);
const PolicyArn = z.string().regex(/^arn:[\w-]+:iam::(\d{12}|aws):policy\/[\x21-\x7e]+$/, {
  message: 'This is not the ARN of a policy.',
});
const AccessKeyId = z.string().regex(/^\w{16,128}$/, 'This is not an access key ID.');
const VersionId = z.string().regex(/^v[1-9]\d*$/, 'This is not a policy version.');
const Description = z
  .string()
  .max(1000, 'The description must be at most 1,000 characters.')
  .optional();
const MaxSessionDuration = z
  .int()
  .min(3600, 'The session duration must be at least 1 hour.')
  .max(43_200, 'The session duration must be at most 12 hours.')
  .optional();

/** AWS leaves out spaces when it measures a policy. */
const document = (kind: PolicyKind, max: number) =>
  z.string().superRefine((text, context) => {
    for (const message of policyProblems(text, kind)) context.addIssue({ code: 'custom', message });
    if (text.replace(/\s/g, '').length > max) {
      context.addIssue({
        code: 'custom',
        message: `The policy must be at most ${max.toLocaleString('en-US')} characters, not counting spaces.`,
      });
    }
  });
const managedDocument = document('identity', 6144);
const trustDocument = document('trust', 8192);

const Tags = tagSet(50).refine(
  (tags) => new Set(tags.map(({ Key }) => Key.toLowerCase())).size === tags.length,
  'Tag keys must be unique. IAM does not tell capital letters apart.',
);
export const iamTags = Tags;
const newTags = z.array(tag).min(1).max(50);
const TagKeys = z.array(z.string().min(1).max(128)).min(1).max(50);

const page = {
  Marker: z.string().min(1).optional(),
  MaxItems: z.int().min(1).max(1000).default(1000),
};
const userOnly = z.strictObject({ UserName });
const groupOnly = z.strictObject({ GroupName });
const roleOnly = z.strictObject({ RoleName });
const policyOnly = z.strictObject({ PolicyArn });
const policyVersion = z.strictObject({ PolicyArn, VersionId });

export const iamInputs = {
  ListUsers: z.strictObject(page),
  GetUser: userOnly,
  CreateUser: z.strictObject({ UserName, Tags: Tags.optional() }),
  DeleteUser: userOnly,
  TagUser: z.strictObject({ UserName, Tags: newTags }),
  UntagUser: z.strictObject({ UserName, TagKeys }),
  ListGroupsForUser: z.strictObject({ UserName, ...page }),
  GetLoginProfile: userOnly,
  DeleteLoginProfile: userOnly,

  ListAccessKeys: z.strictObject({ UserName, ...page }),
  GetAccessKeyLastUsed: z.strictObject({ AccessKeyId }),
  CreateAccessKey: userOnly,
  UpdateAccessKey: z.strictObject({
    UserName,
    AccessKeyId,
    Status: z.enum(['Active', 'Inactive']),
  }),
  DeleteAccessKey: z.strictObject({ UserName, AccessKeyId }),

  ListGroups: z.strictObject(page),
  GetGroup: z.strictObject({ GroupName, ...page }),
  CreateGroup: groupOnly,
  UpdateGroup: z.strictObject({ GroupName, NewGroupName: GroupName }),
  DeleteGroup: groupOnly,
  AddUserToGroup: z.strictObject({ GroupName, UserName }),
  RemoveUserFromGroup: z.strictObject({ GroupName, UserName }),

  ListRoles: z.strictObject(page),
  GetRole: roleOnly,
  CreateRole: z.strictObject({
    RoleName,
    AssumeRolePolicyDocument: trustDocument,
    Description,
    MaxSessionDuration,
    Tags: Tags.optional(),
  }),
  UpdateRole: z.strictObject({ RoleName, Description, MaxSessionDuration }),
  UpdateAssumeRolePolicy: z.strictObject({ RoleName, PolicyDocument: trustDocument }),
  DeleteRole: roleOnly,
  TagRole: z.strictObject({ RoleName, Tags: newTags }),
  UntagRole: z.strictObject({ RoleName, TagKeys }),

  ListPolicies: z.strictObject({ Scope: z.enum(['All', 'AWS', 'Local']).default('All'), ...page }),
  GetPolicy: policyOnly,
  CreatePolicy: z.strictObject({
    PolicyName,
    PolicyDocument: managedDocument,
    Description,
    Tags: Tags.optional(),
  }),
  DeletePolicy: policyOnly,
  TagPolicy: z.strictObject({ PolicyArn, Tags: newTags }),
  UntagPolicy: z.strictObject({ PolicyArn, TagKeys }),
  ListPolicyVersions: z.strictObject({ PolicyArn, ...page }),
  GetPolicyVersion: policyVersion,
  CreatePolicyVersion: z.strictObject({
    PolicyArn,
    PolicyDocument: managedDocument,
    SetAsDefault: z.boolean(),
  }),
  SetDefaultPolicyVersion: policyVersion,
  DeletePolicyVersion: policyVersion,
  ListEntitiesForPolicy: z.strictObject({ PolicyArn, ...page }),

  ListAttachedUserPolicies: z.strictObject({ UserName, ...page }),
  AttachUserPolicy: z.strictObject({ UserName, PolicyArn }),
  DetachUserPolicy: z.strictObject({ UserName, PolicyArn }),
  ListUserPolicies: z.strictObject({ UserName, ...page }),
  GetUserPolicy: z.strictObject({ UserName, PolicyName }),
  PutUserPolicy: z.strictObject({
    UserName,
    PolicyName,
    PolicyDocument: document('identity', 2048),
  }),
  DeleteUserPolicy: z.strictObject({ UserName, PolicyName }),

  ListAttachedGroupPolicies: z.strictObject({ GroupName, ...page }),
  AttachGroupPolicy: z.strictObject({ GroupName, PolicyArn }),
  DetachGroupPolicy: z.strictObject({ GroupName, PolicyArn }),
  ListGroupPolicies: z.strictObject({ GroupName, ...page }),
  GetGroupPolicy: z.strictObject({ GroupName, PolicyName }),
  PutGroupPolicy: z.strictObject({
    GroupName,
    PolicyName,
    PolicyDocument: document('identity', 5120),
  }),
  DeleteGroupPolicy: z.strictObject({ GroupName, PolicyName }),

  ListAttachedRolePolicies: z.strictObject({ RoleName, ...page }),
  AttachRolePolicy: z.strictObject({ RoleName, PolicyArn }),
  DetachRolePolicy: z.strictObject({ RoleName, PolicyArn }),
  ListRolePolicies: z.strictObject({ RoleName, ...page }),
  GetRolePolicy: z.strictObject({ RoleName, PolicyName }),
  PutRolePolicy: z.strictObject({
    RoleName,
    PolicyName,
    PolicyDocument: document('identity', 10_240),
  }),
  DeleteRolePolicy: z.strictObject({ RoleName, PolicyName }),
};

export type IamOperation = keyof typeof iamInputs;
/** What the browser sends, before defaults are filled in. */
export type IamInput<Name extends IamOperation> = z.input<(typeof iamInputs)[Name]>;

interface Paged {
  IsTruncated?: boolean;
  Marker?: string;
}
export interface IamUser {
  UserName: string;
  UserId: string;
  Arn: string;
  Path: string;
  CreateDate: string;
  Tags?: Tag[];
}
export interface IamGroup {
  GroupName: string;
  GroupId: string;
  Arn: string;
  Path: string;
  CreateDate: string;
}
export interface IamRole {
  RoleName: string;
  RoleId: string;
  Arn: string;
  Path: string;
  CreateDate: string;
  AssumeRolePolicyDocument?: string;
  Description?: string;
  MaxSessionDuration?: number;
  Tags?: Tag[];
}
export interface IamPolicy {
  PolicyName: string;
  PolicyId: string;
  Arn: string;
  Path: string;
  DefaultVersionId: string;
  AttachmentCount?: number;
  Description?: string;
  CreateDate: string;
  UpdateDate?: string;
  Tags?: Tag[];
}
export interface IamPolicyVersion {
  VersionId: string;
  IsDefaultVersion: boolean;
  CreateDate: string;
  Document?: string;
}
interface Attached extends Paged {
  AttachedPolicies?: { PolicyName: string; PolicyArn: string }[];
}
interface Inline extends Paged {
  PolicyNames?: string[];
}
interface InlineDocument {
  PolicyName: string;
  PolicyDocument: string;
}

/** The parts of each answer the console uses. Dates are ISO strings, as they arrive over JSON. */
export interface IamOutputs {
  ListUsers: Paged & { Users?: IamUser[] };
  GetUser: { User: IamUser };
  ListGroupsForUser: Paged & { Groups?: IamGroup[] };
  ListAccessKeys: Paged & {
    AccessKeyMetadata?: {
      AccessKeyId: string;
      Status: 'Active' | 'Inactive';
      CreateDate: string;
    }[];
  };
  GetAccessKeyLastUsed: { AccessKeyLastUsed?: { LastUsedDate?: string; ServiceName?: string } };
  CreateAccessKey: { AccessKey: { AccessKeyId: string; SecretAccessKey: string } };
  ListGroups: Paged & { Groups?: IamGroup[] };
  GetGroup: Paged & { Group: IamGroup; Users?: IamUser[] };
  ListRoles: Paged & { Roles?: IamRole[] };
  GetRole: { Role: IamRole };
  ListPolicies: Paged & { Policies?: IamPolicy[] };
  GetPolicy: { Policy: IamPolicy };
  CreatePolicy: { Policy: IamPolicy };
  ListPolicyVersions: Paged & { Versions?: IamPolicyVersion[] };
  GetPolicyVersion: { PolicyVersion: IamPolicyVersion };
  ListEntitiesForPolicy: Paged & {
    PolicyUsers?: { UserName: string }[];
    PolicyGroups?: { GroupName: string }[];
    PolicyRoles?: { RoleName: string }[];
  };
  ListAttachedUserPolicies: Attached;
  ListAttachedGroupPolicies: Attached;
  ListAttachedRolePolicies: Attached;
  ListUserPolicies: Inline;
  ListGroupPolicies: Inline;
  ListRolePolicies: Inline;
  GetUserPolicy: InlineDocument;
  GetGroupPolicy: InlineDocument;
  GetRolePolicy: InlineDocument;
}
