import { iamTags, type IamPolicyVersion, type IamRole, type Tag } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { useParams } from 'react-router';
import type { Command } from '../../commands.ts';
import { Load } from '../../Load.tsx';
import { NameField, TagsField } from './Create.tsx';
import {
  command,
  groupPath,
  policyPath,
  prettyJson,
  rolePath,
  useIam,
  useIamList,
  userPath,
} from './iam.ts';
import { IamForm } from './IamForm.tsx';
import { PolicyEditor } from './PolicyEditor.tsx';

export function RenameGroup() {
  const group = useParams().group!;
  const [name, setName] = useState(group);
  return (
    <IamForm
      title={`Rename ${group}`}
      description="The group keeps its users and permissions. Its ARN changes."
      commands={
        name === group
          ? 'Enter a different name.'
          : [command('UpdateGroup', { GroupName: group, NewGroupName: name })]
      }
      success={`Successfully renamed group to "${name}".`}
      returnTo={groupPath(name || group)}
      cancelTo={groupPath(group)}
    >
      {(error) => (
        <NameField label="Group name" max={128} value={name} error={error} onChange={setName} />
      )}
    </IamForm>
  );
}

export const EditRole = () => (
  <Load query={useIam('GetRole', { RoleName: useParams().role! })} what="role" fresh>
    {({ Role }) => <RoleForm role={Role} />}
  </Load>
);

function RoleForm({ role }: { role: IamRole }) {
  const [description, setDescription] = useState(role.Description ?? '');
  const [seconds, setSeconds] = useState(String(role.MaxSessionDuration ?? 3600));
  return (
    <IamForm
      title={`Edit ${role.RoleName}`}
      commands={[
        command('UpdateRole', {
          RoleName: role.RoleName,
          Description: description,
          MaxSessionDuration: Number(seconds),
        }),
      ]}
      success="Successfully edited role."
      returnTo={rolePath(role.RoleName)}
    >
      {(error) => {
        const aboutDescription = error?.includes('description') ? error : undefined;
        return (
          <SpaceBetween size="l">
            <FormField label="Description" errorText={aboutDescription}>
              <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
            </FormField>
            <FormField
              label="Maximum session duration (seconds)"
              constraintText="From 3600 (1 hour) to 43200 (12 hours)."
              errorText={aboutDescription ? undefined : error}
            >
              <Input
                type="number"
                value={seconds}
                onChange={({ detail }) => setSeconds(detail.value)}
              />
            </FormField>
          </SpaceBetween>
        );
      }}
    </IamForm>
  );
}

export const EditTrust = () => (
  <Load query={useIam('GetRole', { RoleName: useParams().role! })} what="role" fresh>
    {({ Role }) => <TrustForm role={Role} />}
  </Load>
);

function TrustForm({ role }: { role: IamRole }) {
  const [text, setText] = useState(prettyJson(role.AssumeRolePolicyDocument ?? ''));
  return (
    <IamForm
      title="Edit trust policy"
      description={`For role ${role.RoleName}`}
      commands={[
        command('UpdateAssumeRolePolicy', { RoleName: role.RoleName, PolicyDocument: text }),
      ]}
      success="Successfully edited trust policy."
      returnTo={`${rolePath(role.RoleName)}?tab=trust`}
    >
      {(error) => (
        <PolicyEditor
          kind="trust"
          label="Trust policy"
          value={text}
          error={error}
          onChange={setText}
        />
      )}
    </IamForm>
  );
}

export function EditPolicy() {
  const arn = useParams().policy!;
  const versions = useIamList('ListPolicyVersions', { PolicyArn: arn }, ({ Versions }) => Versions);
  return (
    <Load query={versions} what="policy versions" fresh>
      {(list) => <LoadDefault arn={arn} versions={list} />}
    </Load>
  );
}

interface VersionsProps {
  arn: string;
  versions: IamPolicyVersion[];
}
function LoadDefault({ arn, versions }: VersionsProps) {
  const VersionId = versions.find(({ IsDefaultVersion }) => IsDefaultVersion)?.VersionId ?? 'v1';
  return (
    <Load query={useIam('GetPolicyVersion', { PolicyArn: arn, VersionId })} what="policy" fresh>
      {({ PolicyVersion }) => (
        <PolicyForm arn={arn} versions={versions} document={PolicyVersion.Document ?? ''} />
      )}
    </Load>
  );
}

function PolicyForm({ arn, versions, document }: VersionsProps & { document: string }) {
  const [text, setText] = useState(prettyJson(document));
  // IAM keeps five versions. Saving a sixth means giving up the oldest that is not in effect.
  const oldest =
    versions.length >= 5
      ? versions
          .filter(({ IsDefaultVersion }) => !IsDefaultVersion)
          .toSorted((a, b) => Number(a.VersionId.slice(1)) - Number(b.VersionId.slice(1)))[0]
      : undefined;
  const save = command('CreatePolicyVersion', {
    PolicyArn: arn,
    PolicyDocument: text,
    SetAsDefault: true,
  });
  return (
    <IamForm
      title={`Edit ${arn.split('/').at(-1)}`}
      description="Saving creates a new version and makes it the default."
      commands={
        oldest
          ? [command('DeletePolicyVersion', { PolicyArn: arn, VersionId: oldest.VersionId }), save]
          : [save]
      }
      success="Successfully edited policy."
      returnTo={policyPath(arn)}
    >
      {(error) => (
        <SpaceBetween size="l">
          {oldest && (
            <Alert type="warning">
              A policy can have five versions. Saving deletes version {oldest.VersionId}, the oldest
              one that is not the default. This cannot be undone.
            </Alert>
          )}
          <PolicyEditor
            kind="identity"
            label="Policy"
            value={text}
            error={error}
            onChange={setText}
          />
        </SpaceBetween>
      )}
    </IamForm>
  );
}

type TagTarget = 'User' | 'Role' | 'Policy';

export function EditTags() {
  const { user, role, policy } = useParams();
  if (user) return <UserTags name={user} />;
  if (role) return <RoleTags name={role} />;
  return <PolicyTags arn={policy!} />;
}
const UserTags = ({ name }: { name: string }) => (
  <Load query={useIam('GetUser', { UserName: name })} what="tags" fresh>
    {({ User }) => (
      <TagsForm
        kind="User"
        id={{ UserName: name }}
        label={name}
        current={User.Tags ?? []}
        path={userPath(name)}
      />
    )}
  </Load>
);
const RoleTags = ({ name }: { name: string }) => (
  <Load query={useIam('GetRole', { RoleName: name })} what="tags" fresh>
    {({ Role }) => (
      <TagsForm
        kind="Role"
        id={{ RoleName: name }}
        label={name}
        current={Role.Tags ?? []}
        path={rolePath(name)}
      />
    )}
  </Load>
);
const PolicyTags = ({ arn }: { arn: string }) => (
  <Load query={useIam('GetPolicy', { PolicyArn: arn })} what="tags" fresh>
    {({ Policy }) => (
      <TagsForm
        kind="Policy"
        id={{ PolicyArn: arn }}
        label={Policy.PolicyName}
        current={Policy.Tags ?? []}
        path={policyPath(arn)}
      />
    )}
  </Load>
);

interface TagsProps {
  kind: TagTarget;
  id: object;
  label: string;
  current: Tag[];
  path: string;
}
function TagsForm({ kind, id, label, current, path }: TagsProps) {
  const [tags, setTags] = useState(current);
  return (
    <IamForm
      title="Edit tags"
      description={`For ${kind.toLowerCase()} ${label}`}
      commands={tagChanges(kind, id, current, tags)}
      success="Successfully edited tags."
      returnTo={`${path}?tab=tags`}
    >
      {(error) => <TagsField tags={tags} error={error} onChange={setTags} />}
    </IamForm>
  );
}

/** IAM changes tags one by one, so only the differences are sent. */
function tagChanges(kind: TagTarget, id: object, before: Tag[], after: Tag[]): Command[] | string {
  const invalid = iamTags.safeParse(after).error?.issues[0]?.message;
  if (invalid) return invalid;
  const TagKeys = before.map(({ Key }) => Key).filter((key) => !after.some((t) => t.Key === key));
  const Tags = after.filter(
    (tag) => !before.some((old) => old.Key === tag.Key && old.Value === tag.Value),
  );
  if (!TagKeys.length && !Tags.length) return 'Nothing has changed.';
  // Removing first keeps the total within the limit of 50.
  return [
    ...(TagKeys.length ? [command(`Untag${kind}`, { ...id, TagKeys } as never)] : []),
    ...(Tags.length ? [command(`Tag${kind}`, { ...id, Tags } as never)] : []),
  ];
}
