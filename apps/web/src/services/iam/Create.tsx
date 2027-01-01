import type { Tag } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { TagEditor } from '../../TagEditor.tsx';
import { command, groupPath, rolePath, userPath } from './iam.ts';
import { IamForm } from './IamForm.tsx';
import { PolicyEditor } from './PolicyEditor.tsx';

interface NameProps {
  label: string;
  max: number;
  value: string;
  error?: string | undefined;
  onChange: (value: string) => void;
}
export const NameField = ({ label, max, value, error, onChange }: NameProps) => (
  <FormField
    label={label}
    constraintText={`At most ${max} characters. Use letters, numbers and + = , . @ _ -`}
    errorText={error}
  >
    <Input
      value={value}
      onChange={({ detail }) => onChange(detail.value)}
      autoComplete={false}
      spellcheck={false}
      ariaRequired
    />
  </FormField>
);

interface TagsProps {
  tags: Tag[];
  error?: string | undefined;
  onChange: (tags: Tag[]) => void;
}
export const TagsField = ({ tags, error, onChange }: TagsProps) => (
  <FormField label="Tags - optional" errorText={error} stretch>
    <TagEditor tags={tags} limit={50} onChange={onChange} />
  </FormField>
);

/** The form reports one problem at a time. This puts it next to the field it is about. */
const about = (error: string | undefined, pattern: RegExp) =>
  error && pattern.test(error) ? error : undefined;
const nameProblem = /name/i;
const tagProblem = /\btags?\b/i;

export function CreateUser() {
  const [name, setName] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  return (
    <IamForm
      title="Create user"
      description="Add permissions, groups and access keys after creating the user."
      submitText="Create user"
      commands={[command('CreateUser', { UserName: name, ...(tags.length && { Tags: tags }) })]}
      success={`Successfully created user "${name}".`}
      returnTo={name ? userPath(name) : '/iam/users'}
      cancelTo="/iam/users"
    >
      {(error) => (
        <SpaceBetween size="l">
          <NameField
            label="User name"
            max={64}
            value={name}
            error={about(error, nameProblem)}
            onChange={setName}
          />
          <TagsField tags={tags} error={about(error, tagProblem)} onChange={setTags} />
        </SpaceBetween>
      )}
    </IamForm>
  );
}

export function CreateGroup() {
  const [name, setName] = useState('');
  return (
    <IamForm
      title="Create user group"
      description="Add users and permissions after creating the group."
      submitText="Create group"
      commands={[command('CreateGroup', { GroupName: name })]}
      success={`Successfully created group "${name}".`}
      returnTo={name ? groupPath(name) : '/iam/groups'}
      cancelTo="/iam/groups"
    >
      {(error) => (
        <NameField label="Group name" max={128} value={name} error={error} onChange={setName} />
      )}
    </IamForm>
  );
}

const pretty = (value: unknown) => JSON.stringify(value, null, 2);

export function CreatePolicy() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [document, setDocument] = useState(
    pretty({
      Version: '2012-10-17',
      Statement: [{ Sid: 'Statement1', Effect: 'Allow', Action: [], Resource: [] }],
    }),
  );
  return (
    <IamForm
      title="Create policy"
      submitText="Create policy"
      commands={[
        command('CreatePolicy', {
          PolicyName: name,
          PolicyDocument: document,
          ...(description && { Description: description }),
          ...(tags.length && { Tags: tags }),
        }),
      ]}
      success={`Successfully created policy "${name}".`}
      returnTo="/iam/policies"
    >
      {(error) => {
        const aboutName = about(error, /policy name/);
        const aboutDescription = about(error, /description/);
        const aboutTags = about(error, tagProblem);
        return (
          <SpaceBetween size="l">
            <NameField
              label="Policy name"
              max={128}
              value={name}
              error={aboutName}
              onChange={setName}
            />
            <PolicyEditor
              kind="identity"
              label="Policy"
              value={document}
              error={aboutName || aboutDescription || aboutTags ? undefined : error}
              onChange={setDocument}
            />
            <FormField
              label="Description - optional"
              constraintText="You cannot change the description later."
              errorText={aboutDescription}
            >
              <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
            </FormField>
            <TagsField tags={tags} error={aboutTags} onChange={setTags} />
          </SpaceBetween>
        );
      }}
    </IamForm>
  );
}

const trustedServices = [
  { value: 'ec2.amazonaws.com', label: 'EC2' },
  { value: 'lambda.amazonaws.com', label: 'Lambda' },
  { value: 'ecs-tasks.amazonaws.com', label: 'Elastic Container Service Task' },
  { value: 'apigateway.amazonaws.com', label: 'API Gateway' },
  { value: 'cloudformation.amazonaws.com', label: 'CloudFormation' },
  { value: 'events.amazonaws.com', label: 'EventBridge' },
  { value: 'states.amazonaws.com', label: 'Step Functions' },
];
const trust = (Principal: object) =>
  pretty({
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Principal, Action: 'sts:AssumeRole' }],
  });

export function CreateRole() {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [entity, setEntity] = useState('service');
  const [service, setService] = useState(trustedServices[0]!);
  const [account, setAccount] = useState('');
  const [custom, setCustom] = useState(trust({}));
  const document =
    entity === 'service'
      ? trust({ Service: service.value })
      : entity === 'account'
        ? trust({ AWS: `arn:aws:iam::${account}:root` })
        : custom;
  const accountProblem =
    entity === 'account' && !/^\d{12}$/.test(account) ? 'Enter a 12-digit account ID.' : undefined;

  return (
    <IamForm
      title="Create role"
      description="Add permissions after creating the role."
      submitText="Create role"
      commands={
        accountProblem ?? [
          command('CreateRole', {
            RoleName: name,
            AssumeRolePolicyDocument: document,
            ...(description && { Description: description }),
            ...(tags.length && { Tags: tags }),
          }),
        ]
      }
      success={`Successfully created role "${name}".`}
      returnTo={name ? rolePath(name) : '/iam/roles'}
      cancelTo="/iam/roles"
    >
      {(error) => {
        const aboutName = about(error, /role name/);
        const aboutDescription = about(error, /description/);
        const aboutTags = about(error, tagProblem);
        return (
          <SpaceBetween size="l">
            <FormField label="Trusted entity type" description="Who can use this role.">
              <RadioGroup
                value={entity}
                onChange={({ detail }) => {
                  // Starting from the last choice is easier than starting from nothing.
                  if (detail.value === 'custom' && !accountProblem) setCustom(document);
                  setEntity(detail.value);
                }}
                items={[
                  { value: 'service', label: 'AWS service' },
                  { value: 'account', label: 'AWS account' },
                  { value: 'custom', label: 'Custom trust policy' },
                ]}
              />
            </FormField>
            {entity === 'service' && (
              <FormField
                label="Service"
                description="Use a custom trust policy for other services."
              >
                <Select
                  options={trustedServices}
                  selectedOption={service}
                  onChange={({ detail }) =>
                    setService(
                      trustedServices.find(({ value }) => value === detail.selectedOption.value)!,
                    )
                  }
                />
              </FormField>
            )}
            {entity === 'account' && (
              <FormField label="Account ID" errorText={about(error, /account ID/)}>
                <Input
                  value={account}
                  inputMode="numeric"
                  onChange={({ detail }) => setAccount(detail.value)}
                />
              </FormField>
            )}
            {entity === 'custom' && (
              <PolicyEditor
                kind="trust"
                label="Trust policy"
                value={custom}
                error={aboutName || aboutDescription || aboutTags ? undefined : error}
                onChange={setCustom}
              />
            )}
            <NameField
              label="Role name"
              max={64}
              value={name}
              error={aboutName}
              onChange={setName}
            />
            <FormField label="Description - optional" errorText={aboutDescription}>
              <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
            </FormField>
            <TagsField tags={tags} error={aboutTags} onChange={setTags} />
          </SpaceBetween>
        );
      }}
    </IamForm>
  );
}
