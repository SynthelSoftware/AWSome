import type { LifecycleRule } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Checkbox from '@cloudscape-design/components/checkbox';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { bucketPath, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

export const CreateLifecycleRule = () => (
  <LoadSetting operation="GetBucketLifecycleConfiguration">
    {(data) => <RuleForm existing={data?.Rules ?? []} />}
  </LoadSetting>
);

const actions = [
  { id: 'current', label: 'Expire current versions of objects', days: 'Days after creation' },
  {
    id: 'noncurrent',
    label: 'Permanently delete noncurrent versions of objects',
    days: 'Days after objects become noncurrent',
  },
  { id: 'uploads', label: 'Delete incomplete multipart uploads', days: 'Number of days' },
] as const;
type Action = (typeof actions)[number]['id'];

function RuleForm({ existing }: { existing: LifecycleRule[] }) {
  const { name } = useBucket();
  const [ruleName, setRuleName] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [limited, setLimited] = useState(true);
  const [prefix, setPrefix] = useState('');
  const [chosen, setChosen] = useState<Partial<Record<Action, string>>>({});
  const days = (action: Action) => Number(chosen[action]);

  const rule: LifecycleRule = {
    ID: ruleName.trim(),
    Status: enabled ? 'Enabled' : 'Disabled',
    Filter: limited ? { Prefix: prefix } : {},
    ...(chosen.current !== undefined && { Expiration: { Days: days('current') } }),
    ...(chosen.noncurrent !== undefined && {
      NoncurrentVersionExpiration: { NoncurrentDays: days('noncurrent') },
    }),
    ...(chosen.uploads !== undefined && {
      AbortIncompleteMultipartUpload: { DaysAfterInitiation: days('uploads') },
    }),
  };
  const missing = !rule.ID
    ? 'Enter a rule name.'
    : limited && !prefix
      ? 'Enter a prefix, or apply the rule to all objects.'
      : undefined;

  return (
    <SettingForm
      title="Create lifecycle rule"
      operation="PutBucketLifecycleConfiguration"
      submitText="Create rule"
      // AWS replaces the whole list, so the existing rules are sent along.
      input={missing ?? { Bucket: name, LifecycleConfiguration: { Rules: [...existing, rule] } }}
      success={`Successfully created lifecycle rule "${rule.ID}".`}
      returnTo={`${bucketPath(name)}?tab=management`}
    >
      {(error) => (
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          <FormField label="Lifecycle rule name" constraintText="Up to 255 characters.">
            <Input value={ruleName} onChange={({ detail }) => setRuleName(detail.value)} />
          </FormField>
          <FormField label="Status">
            <RadioGroup
              value={enabled ? 'on' : 'off'}
              onChange={({ detail }) => setEnabled(detail.value === 'on')}
              items={[
                { value: 'on', label: 'Enabled' },
                { value: 'off', label: 'Disabled' },
              ]}
            />
          </FormField>
          <FormField label="Choose a rule scope">
            <RadioGroup
              value={limited ? 'limited' : 'all'}
              onChange={({ detail }) => setLimited(detail.value === 'limited')}
              items={[
                { value: 'limited', label: 'Limit the scope of this rule using a prefix' },
                { value: 'all', label: 'Apply to all objects in the bucket' },
              ]}
            />
          </FormField>
          {limited && (
            <FormField label="Prefix" constraintText="For example: logs/">
              <Input value={prefix} onChange={({ detail }) => setPrefix(detail.value)} />
            </FormField>
          )}
          <FormField
            label="Lifecycle rule actions"
            description='For transitions between storage classes, tags or sizes, use "Edit as JSON".'
          >
            <SpaceBetween size="s">
              {actions.map(({ id, label, days: daysLabel }) => (
                <div key={id}>
                  <Checkbox
                    checked={chosen[id] !== undefined}
                    onChange={({ detail }) =>
                      setChosen({ ...chosen, [id]: detail.checked ? '' : undefined })
                    }
                  >
                    {label}
                  </Checkbox>
                  {chosen[id] !== undefined && (
                    <FormField label={daysLabel}>
                      <Input
                        type="number"
                        inputMode="numeric"
                        value={chosen[id]}
                        onChange={({ detail }) => setChosen({ ...chosen, [id]: detail.value })}
                      />
                    </FormField>
                  )}
                </div>
              ))}
            </SpaceBetween>
          </FormField>
        </SpaceBetween>
      )}
    </SettingForm>
  );
}
