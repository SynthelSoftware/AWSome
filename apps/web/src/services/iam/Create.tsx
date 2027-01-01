import type { Tag } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { TagEditor } from '../../TagEditor.tsx';
import { command, groupPath } from './iam.ts';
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
export const about = (error: string | undefined, pattern: RegExp) =>
  error && pattern.test(error) ? error : undefined;
export const tagProblem = /\btags?\b/i;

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

export const pretty = (value: unknown) => JSON.stringify(value, null, 2);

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
