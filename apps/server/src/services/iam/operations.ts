import * as iam from '@aws-sdk/client-iam';
import { iamInputs, type IamOperation } from '@awsome/shared';
import type { z } from 'zod';
import { defineOperation, type Operation } from '../../operation.ts';

type Input<Name extends IamOperation> = z.output<(typeof iamInputs)[Name]>;

/** IAM commands take the checked input as it is, so an operation needs only its command. */
function define<Name extends IamOperation>(
  name: Name,
  Command: new (input: Input<Name>) => object,
): Operation {
  return defineOperation<Input<Name>>({
    kind: /^(Get|List)/.test(name) ? 'read' : 'write',
    // Listed here only when iam.integration.test.ts proves it. Keep docs/SUPPORT_MATRIX.md in step.
    status: 'supported',
    paginated: 'Marker' in iamInputs[name].shape,
    timeoutMs: 15_000,
    input: iamInputs[name] as unknown as z.ZodType<Input<Name>>,
    run: (input, { clients, signal }) =>
      clients.iam.send(new Command(input) as iam.ListUsersCommand, { abortSignal: signal }),
  });
}

export const iamOperations: Record<IamOperation, Operation> = {
  ListUsers: define('ListUsers', iam.ListUsersCommand),
  GetUser: define('GetUser', iam.GetUserCommand),
  CreateUser: define('CreateUser', iam.CreateUserCommand),
  DeleteUser: define('DeleteUser', iam.DeleteUserCommand),
  TagUser: define('TagUser', iam.TagUserCommand),
  UntagUser: define('UntagUser', iam.UntagUserCommand),
  ListGroupsForUser: define('ListGroupsForUser', iam.ListGroupsForUserCommand),
  GetLoginProfile: define('GetLoginProfile', iam.GetLoginProfileCommand),
  DeleteLoginProfile: define('DeleteLoginProfile', iam.DeleteLoginProfileCommand),
  ListAccessKeys: define('ListAccessKeys', iam.ListAccessKeysCommand),
  GetAccessKeyLastUsed: define('GetAccessKeyLastUsed', iam.GetAccessKeyLastUsedCommand),
  CreateAccessKey: define('CreateAccessKey', iam.CreateAccessKeyCommand),
  UpdateAccessKey: define('UpdateAccessKey', iam.UpdateAccessKeyCommand),
  DeleteAccessKey: define('DeleteAccessKey', iam.DeleteAccessKeyCommand),
  ListGroups: define('ListGroups', iam.ListGroupsCommand),
  GetGroup: define('GetGroup', iam.GetGroupCommand),
  CreateGroup: define('CreateGroup', iam.CreateGroupCommand),
  UpdateGroup: define('UpdateGroup', iam.UpdateGroupCommand),
  DeleteGroup: define('DeleteGroup', iam.DeleteGroupCommand),
  AddUserToGroup: define('AddUserToGroup', iam.AddUserToGroupCommand),
  RemoveUserFromGroup: define('RemoveUserFromGroup', iam.RemoveUserFromGroupCommand),
  ListRoles: define('ListRoles', iam.ListRolesCommand),
  GetRole: define('GetRole', iam.GetRoleCommand),
  CreateRole: define('CreateRole', iam.CreateRoleCommand),
  UpdateRole: define('UpdateRole', iam.UpdateRoleCommand),
  UpdateAssumeRolePolicy: define('UpdateAssumeRolePolicy', iam.UpdateAssumeRolePolicyCommand),
  DeleteRole: define('DeleteRole', iam.DeleteRoleCommand),
  TagRole: define('TagRole', iam.TagRoleCommand),
  UntagRole: define('UntagRole', iam.UntagRoleCommand),
  ListPolicies: define('ListPolicies', iam.ListPoliciesCommand),
  GetPolicy: define('GetPolicy', iam.GetPolicyCommand),
  CreatePolicy: define('CreatePolicy', iam.CreatePolicyCommand),
  DeletePolicy: define('DeletePolicy', iam.DeletePolicyCommand),
  TagPolicy: define('TagPolicy', iam.TagPolicyCommand),
  UntagPolicy: define('UntagPolicy', iam.UntagPolicyCommand),
  ListPolicyVersions: define('ListPolicyVersions', iam.ListPolicyVersionsCommand),
  GetPolicyVersion: define('GetPolicyVersion', iam.GetPolicyVersionCommand),
  CreatePolicyVersion: define('CreatePolicyVersion', iam.CreatePolicyVersionCommand),
  SetDefaultPolicyVersion: define('SetDefaultPolicyVersion', iam.SetDefaultPolicyVersionCommand),
  DeletePolicyVersion: define('DeletePolicyVersion', iam.DeletePolicyVersionCommand),
  ListEntitiesForPolicy: define('ListEntitiesForPolicy', iam.ListEntitiesForPolicyCommand),
  ListAttachedUserPolicies: define('ListAttachedUserPolicies', iam.ListAttachedUserPoliciesCommand),
  AttachUserPolicy: define('AttachUserPolicy', iam.AttachUserPolicyCommand),
  DetachUserPolicy: define('DetachUserPolicy', iam.DetachUserPolicyCommand),
  ListUserPolicies: define('ListUserPolicies', iam.ListUserPoliciesCommand),
  GetUserPolicy: define('GetUserPolicy', iam.GetUserPolicyCommand),
  PutUserPolicy: define('PutUserPolicy', iam.PutUserPolicyCommand),
  DeleteUserPolicy: define('DeleteUserPolicy', iam.DeleteUserPolicyCommand),
  ListAttachedGroupPolicies: define(
    'ListAttachedGroupPolicies',
    iam.ListAttachedGroupPoliciesCommand,
  ),
  AttachGroupPolicy: define('AttachGroupPolicy', iam.AttachGroupPolicyCommand),
  DetachGroupPolicy: define('DetachGroupPolicy', iam.DetachGroupPolicyCommand),
  ListGroupPolicies: define('ListGroupPolicies', iam.ListGroupPoliciesCommand),
  GetGroupPolicy: define('GetGroupPolicy', iam.GetGroupPolicyCommand),
  PutGroupPolicy: define('PutGroupPolicy', iam.PutGroupPolicyCommand),
  DeleteGroupPolicy: define('DeleteGroupPolicy', iam.DeleteGroupPolicyCommand),
  ListAttachedRolePolicies: define('ListAttachedRolePolicies', iam.ListAttachedRolePoliciesCommand),
  AttachRolePolicy: define('AttachRolePolicy', iam.AttachRolePolicyCommand),
  DetachRolePolicy: define('DetachRolePolicy', iam.DetachRolePolicyCommand),
  ListRolePolicies: define('ListRolePolicies', iam.ListRolePoliciesCommand),
  GetRolePolicy: define('GetRolePolicy', iam.GetRolePolicyCommand),
  PutRolePolicy: define('PutRolePolicy', iam.PutRolePolicyCommand),
  DeleteRolePolicy: define('DeleteRolePolicy', iam.DeleteRolePolicyCommand),
};
