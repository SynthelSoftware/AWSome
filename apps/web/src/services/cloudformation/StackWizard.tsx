import { cloudformationInputs, type Stack, type Tag } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import FileUpload from '@cloudscape-design/components/file-upload';
import FormField from '@cloudscape-design/components/form-field';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import RadioGroup from '@cloudscape-design/components/radio-group';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useEffect, useState } from 'react';
import { CodeEditor } from '../../CodeEditor.tsx';
import { CommandWizard } from '../../CommandWizard.tsx';
import { Check, SelectField, Stack as Fields, TextField } from '../../fields.tsx';
import { KindEdit } from '../../kind.tsx';
import { Load } from '../../Load.tsx';
import { TagEditor } from '../../TagEditor.tsx';
import { cloudformation, languageOfTemplate, stacks, useTemplate } from './stacks.tsx';

export const CreateStack = () => <StackWizard template="" />;
export const UpdateStack = () => (
  <KindEdit kind={stacks}>{(stack) => <UpdateLoader stack={stack} />}</KindEdit>
);
const UpdateLoader = ({ stack }: { stack: Stack }) => (
  <Load query={useTemplate(stack.StackName)} what="template" fresh>
    {({ TemplateBody = '' }) => <StackWizard stack={stack} template={TemplateBody} />}
  </Load>
);

/** The text after a pause in typing, so not every key is sent to be checked. */
function useSettled(text: string) {
  const [settled, setSettled] = useState(text);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(text), 400);
    return () => clearTimeout(timer);
  }, [text]);
  return settled;
}

function StackWizard({ stack, template }: { stack?: Stack; template: string }) {
  const runner = cloudformation.useRunner();
  const [source, setSource] = useState('editor');
  const [text, setText] = useState(template);
  const [files, setFiles] = useState<File[]>([]);
  const [name, setName] = useState(stack?.StackName ?? '');
  const [values, setValues] = useState<Record<string, string>>({});
  const [tags, setTags] = useState<Tag[]>(stack?.Tags ?? []);
  const [rollback, setRollback] = useState(!stack?.DisableRollback);
  const [isProtected, setProtected] = useState(false);
  const [acknowledged, setAcknowledged] = useState(false);
  const settled = useSettled(text);
  const templateIssue = cloudformationInputs.GetTemplateSummary.safeParse({ TemplateBody: text })
    .error?.issues[0]?.message;
  const summary = cloudformation.useCall(
    'GetTemplateSummary',
    { TemplateBody: settled },
    { enabled: templateIssue === undefined && settled !== '' },
  );
  const parameters = summary.data?.Parameters ?? [];
  const old = new Map(stack?.Parameters?.map((one) => [one.ParameterKey, one.ParameterValue]));
  const valueOf = (key: string, fallback = '') => values[key] ?? old.get(key) ?? fallback;
  const types = summary.data?.ResourceTypes ?? [];
  const capabilities = [
    ...(types.some((type) => type.startsWith('AWS::IAM::'))
      ? ['CAPABILITY_IAM' as const, 'CAPABILITY_NAMED_IAM' as const]
      : []),
    ...(summary.data?.DeclaredTransforms?.length ? ['CAPABILITY_AUTO_EXPAND' as const] : []),
  ];
  const change = {
    StackName: name,
    TemplateBody: text,
    ...(parameters.length && {
      Parameters: parameters.map(({ ParameterKey, DefaultValue, NoEcho }) =>
        // A hidden value comes back as asterisks, which must not be saved.
        NoEcho && old.has(ParameterKey) && values[ParameterKey] === undefined
          ? { ParameterKey, UsePreviousValue: true as const }
          : { ParameterKey, ParameterValue: valueOf(ParameterKey, DefaultValue) },
      ),
    }),
    ...(capabilities.length && { Capabilities: capabilities }),
    ...((tags.length || stack) && { Tags: tags }),
    DisableRollback: !rollback,
  };
  const command = stack
    ? cloudformation.command('UpdateStack', change)
    : cloudformation.command('CreateStack', {
        ...change,
        EnableTerminationProtection: isProtected,
      });
  const secrets = parameters
    .filter(({ NoEcho }) => NoEcho)
    .map(({ ParameterKey, DefaultValue }) => valueOf(ParameterKey, DefaultValue));
  const issue = cloudformationInputs.UpdateStack.safeParse(change).error?.issues[0];
  const empty = parameters.find(
    ({ ParameterKey, DefaultValue, NoEcho }) =>
      DefaultValue === undefined &&
      valueOf(ParameterKey) === '' &&
      !(NoEcho && old.has(ParameterKey)),
  );
  const done = stack ? 'updating' : 'creating';
  return (
    <CommandWizard
      runner={runner}
      commands={[{ ...command, secrets }]}
      submitText="Submit"
      success={`Successfully started ${done} stack ${name}.`}
      returnTo={`/cloudformation/stacks/${name}`}
      cancelTo={stack ? `/cloudformation/stacks/${name}` : '/cloudformation/stacks'}
      steps={[
        {
          title: stack ? 'Update stack' : 'Create stack',
          description: 'A template describes the resources, in JSON or YAML.',
          problem:
            templateIssue ??
            (summary.isError
              ? summary.error.message
              : text !== settled || !summary.data
                ? 'The template is still being checked. Try again in a moment.'
                : undefined),
          content: (error) => (
            <Fields>
              <FormField label="Specify template">
                <RadioGroup
                  value={source}
                  onChange={({ detail }) => setSource(detail.value)}
                  items={[
                    { value: 'editor', label: 'Write or change the template here' },
                    { value: 'file', label: 'Upload a template file' },
                  ]}
                />
              </FormField>
              {source === 'file' && (
                <FormField
                  label="Template file"
                  constraintText="JSON or YAML, at most 51,200 bytes."
                >
                  <FileUpload
                    value={files}
                    accept=".json,.yaml,.yml,.template,.txt"
                    onChange={({ detail }) => {
                      setFiles(detail.value);
                      const [file] = detail.value;
                      if (file) {
                        void file.text().then((content) => {
                          setText(content);
                          setSource('editor');
                        });
                      }
                    }}
                    i18nStrings={{
                      uploadButtonText: () => 'Choose file',
                      dropzoneText: () => 'Drop file to upload',
                      removeFileAriaLabel: () => 'Remove file',
                      limitShowFewer: 'Show fewer',
                      limitShowMore: 'Show more',
                      errorIconAriaLabel: 'Error',
                    }}
                  />
                </FormField>
              )}
              {source === 'editor' && (
                <FormField label="Template" errorText={error} stretch>
                  <CodeEditor
                    key={files[0]?.name}
                    language={languageOfTemplate(text)}
                    initialValue={text}
                    onChange={setText}
                    ariaLabel="Template"
                  />
                </FormField>
              )}
              {summary.isFetching && (
                <StatusIndicator type="loading">Checking the template</StatusIndicator>
              )}
              {!summary.isFetching && summary.data && text === settled && (
                <StatusIndicator>
                  {`${types.length} resource types, ${parameters.length} parameters`}
                </StatusIndicator>
              )}
            </Fields>
          ),
        },
        {
          title: 'Specify stack details',
          problem:
            (issue?.path[0] === 'StackName' ? issue.message : undefined) ??
            (empty && `Enter a value for ${empty.ParameterKey}.`),
          content: (error) => (
            <Fields>
              {stack ? (
                <FormField label="Stack name">{name}</FormField>
              ) : (
                <TextField
                  title="Stack name"
                  value={name}
                  onChange={setName}
                  constraint="Letters, numbers and hyphens. It starts with a letter and has at most 128 characters."
                  error={issue?.path[0] === 'StackName' ? error : undefined}
                />
              )}
              {parameters.map((one) => {
                const { ParameterKey, DefaultValue, Description, NoEcho } = one;
                const allowed = one.ParameterConstraints?.AllowedValues;
                const field = {
                  title: ParameterKey,
                  description: Description,
                  value: valueOf(ParameterKey, DefaultValue),
                  onChange: (value: string) => setValues({ ...values, [ParameterKey]: value }),
                  error: issue?.path[0] !== 'StackName' && empty === one ? error : undefined,
                };
                return allowed?.length ? (
                  <SelectField
                    key={ParameterKey}
                    {...field}
                    options={allowed.map((value) => ({ value }))}
                  />
                ) : (
                  <TextField key={ParameterKey} {...field} password={NoEcho === true} />
                );
              })}
              {parameters.length === 0 && 'This template has no parameters.'}
            </Fields>
          ),
        },
        {
          title: 'Configure stack options',
          problem: issue?.path[0] === 'Tags' ? issue.message : undefined,
          content: (error) => (
            <Fields>
              <FormField label="Tags - optional" errorText={error} stretch>
                <TagEditor tags={tags} limit={50} onChange={setTags} />
              </FormField>
              <FormField label="Stack failure options">
                <RadioGroup
                  value={rollback ? 'rollback' : 'keep'}
                  onChange={({ detail }) => setRollback(detail.value === 'rollback')}
                  items={[
                    { value: 'rollback', label: 'Roll back all stack resources' },
                    { value: 'keep', label: 'Preserve successfully provisioned resources' },
                  ]}
                />
              </FormField>
              {!stack && (
                <Check
                  checked={isProtected}
                  onChange={setProtected}
                  description="The stack cannot be deleted by accident."
                >
                  Activate termination protection
                </Check>
              )}
            </Fields>
          ),
        },
        {
          title: 'Review',
          problem:
            capabilities.length && !acknowledged
              ? 'Confirm that the template may do this.'
              : undefined,
          content: (error) => (
            <Fields>
              <KeyValuePairs
                columns={3}
                items={[
                  { label: 'Stack name', value: name },
                  { label: 'Resource types', value: types.join(', ') || '-' },
                  {
                    label: 'On failure',
                    value: rollback ? 'Roll back' : 'Keep what was created',
                  },
                  ...parameters.map(({ ParameterKey, DefaultValue, NoEcho }) => ({
                    label: ParameterKey,
                    value: NoEcho ? '(hidden)' : valueOf(ParameterKey, DefaultValue) || '-',
                  })),
                ]}
              />
              {capabilities.length > 0 && (
                <>
                  <FormField errorText={error}>
                    <Check checked={acknowledged} onChange={setAcknowledged}>
                      {capabilities.includes('CAPABILITY_AUTO_EXPAND')
                        ? 'I acknowledge that the template may create IAM resources and use macros.'
                        : 'I acknowledge that AWS CloudFormation might create IAM resources.'}
                    </Check>
                  </FormField>
                  <Alert type="info">
                    IAM resources can give others access. Check that the template is one you trust.
                  </Alert>
                </>
              )}
            </Fields>
          ),
        },
      ]}
    />
  );
}
