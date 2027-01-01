import { iamInputs, type Tag } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Container from '@cloudscape-design/components/container';
import FormField from '@cloudscape-design/components/form-field';
import Header from '@cloudscape-design/components/header';
import Input from '@cloudscape-design/components/input';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { CommandWizard } from '../../CommandWizard.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { about, NameField, pretty, tagProblem, TagsField } from './Create.tsx';
import { Document } from './Details.tsx';
import { attach, command, iamRunner, rolePath, useGroups, userPath } from './iam.ts';
import { policyColumns, usePolicyFilter } from './Lists.tsx';
import { PolicyEditor } from './PolicyEditor.tsx';

interface PickerProps {
  chosen: string[];
  onChosen: (keys: string[]) => void;
}
function PolicyPicker(props: PickerProps) {
  const { query, filters } = usePolicyFilter();
  return (
    <ResourceTable
      id="iam.attach"
      title="Permissions policies"
      description={`${props.chosen.length} chosen. Policies can also be attached later.`}
      singular="policy"
      plural="policies"
      query={query}
      filters={filters}
      keyOf={({ Arn }) => Arn}
      nameOf={({ PolicyName }) => PolicyName}
      selection="multi"
      columns={policyColumns}
      {...props}
    />
  );
}
const GroupPicker = (props: PickerProps) => (
  <ResourceTable
    id="iam.pick-groups"
    title="User groups"
    description="The user gets the permissions of these groups."
    singular="group"
    plural="groups"
    query={useGroups()}
    keyOf={({ GroupName }) => GroupName}
    nameOf={({ GroupName }) => GroupName}
    selection="multi"
    columns={[
      {
        id: 'name',
        header: 'Group name',
        cell: ({ GroupName }) => GroupName,
        sortingField: 'GroupName',
      },
    ]}
    {...props}
  />
);
const names = (keys: string[]) =>
  keys.length ? keys.map((key) => key.split('/').at(-1)).join(', ') : 'None';

export function CreateUser() {
  const [name, setName] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  const [way, setWay] = useState('group');
  const [groups, setGroups] = useState<string[]>([]);
  const [policies, setPolicies] = useState<string[]>([]);
  const user = { UserName: name, ...(tags.length && { Tags: tags }) };
  const issue = iamInputs.CreateUser.safeParse(user).error?.issues;
  return (
    <CommandWizard
      runner={iamRunner}
      submitText="Create user"
      success={`Successfully created user "${name}".`}
      returnTo={name ? userPath(name) : '/iam/users'}
      cancelTo="/iam/users"
      commands={[
        command('CreateUser', user),
        ...(way === 'group'
          ? groups.map((GroupName) => command('AddUserToGroup', { GroupName, UserName: name }))
          : policies.map((arn) => attach({ kind: 'User', name }, arn))),
      ]}
      steps={[
        {
          title: 'Specify user details',
          problem: issue?.find(({ path }) => path[0] === 'UserName')?.message,
          content: (error) => (
            <NameField label="User name" max={64} value={name} error={error} onChange={setName} />
          ),
        },
        {
          title: 'Set permissions',
          description: 'Groups are the easiest way to manage the permissions of several users.',
          bare: true,
          content: () => (
            <SpaceBetween size="l">
              <Container>
                <FormField label="Permissions options">
                  <RadioGroup
                    value={way}
                    onChange={({ detail }) => setWay(detail.value)}
                    items={[
                      { value: 'group', label: 'Add user to group' },
                      { value: 'attach', label: 'Attach policies directly' },
                    ]}
                  />
                </FormField>
              </Container>
              {way === 'group' ? (
                <GroupPicker chosen={groups} onChosen={setGroups} />
              ) : (
                <PolicyPicker chosen={policies} onChosen={setPolicies} />
              )}
            </SpaceBetween>
          ),
        },
        {
          title: 'Review and create',
          problem: issue?.[0]?.message,
          content: (error) => (
            <SpaceBetween size="l">
              <KeyValuePairs
                columns={2}
                items={[
                  { label: 'User name', value: name },
                  way === 'group'
                    ? { label: 'User groups', value: names(groups) }
                    : { label: 'Permissions policies', value: names(policies) },
                ]}
              />
              <TagsField tags={tags} error={error} onChange={setTags} />
            </SpaceBetween>
          ),
        },
      ]}
    />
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
  const [policies, setPolicies] = useState<string[]>([]);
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
  const role = {
    RoleName: name,
    AssumeRolePolicyDocument: document,
    ...(description && { Description: description }),
    ...(tags.length && { Tags: tags }),
  };
  const issues = iamInputs.CreateRole.safeParse(role).error?.issues ?? [];
  const aboutTrust = issues.find(({ path }) => path[0] === 'AssumeRolePolicyDocument');

  return (
    <CommandWizard
      runner={iamRunner}
      submitText="Create role"
      success={`Successfully created role "${name}".`}
      returnTo={name ? rolePath(name) : '/iam/roles'}
      cancelTo="/iam/roles"
      commands={[
        command('CreateRole', role),
        ...policies.map((arn) => attach({ kind: 'Role', name }, arn)),
      ]}
      steps={[
        {
          title: 'Select trusted entity',
          problem: accountProblem ?? aboutTrust?.message,
          content: (error) => (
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
                <FormField label="Account ID" errorText={error}>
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
                  error={error}
                  onChange={setCustom}
                />
              )}
            </SpaceBetween>
          ),
        },
        {
          title: 'Add permissions',
          bare: true,
          content: () => <PolicyPicker chosen={policies} onChosen={setPolicies} />,
        },
        {
          title: 'Name, review, and create',
          problem: issues[0]?.message,
          content: (error) => (
            <SpaceBetween size="l">
              <NameField
                label="Role name"
                max={64}
                value={name}
                error={about(error, /role name/)}
                onChange={setName}
              />
              <FormField label="Description - optional" errorText={about(error, /description/)}>
                <Input
                  value={description}
                  onChange={({ detail }) => setDescription(detail.value)}
                />
              </FormField>
              <div>
                <Header variant="h3">Trust policy</Header>
                <Document>{document}</Document>
              </div>
              <div>
                <Box variant="awsui-key-label">Permissions policies</Box>
                {names(policies)}
              </div>
              <TagsField tags={tags} error={about(error, tagProblem)} onChange={setTags} />
            </SpaceBetween>
          ),
        },
      ]}
    />
  );
}
