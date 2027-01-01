import Alert from '@cloudscape-design/components/alert';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { bucketPath, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

export const EditVersioning = () => (
  <LoadSetting operation="GetBucketVersioning">
    {(data) => <VersioningForm current={data?.Status} />}
  </LoadSetting>
);

function VersioningForm({ current }: { current: 'Enabled' | 'Suspended' | undefined }) {
  const { name } = useBucket();
  const [status, setStatus] = useState(current);
  return (
    <SettingForm
      title="Edit Bucket Versioning"
      operation="PutBucketVersioning"
      input={
        status
          ? { Bucket: name, VersioningConfiguration: { Status: status } }
          : 'Choose Enable to turn versioning on.'
      }
      success="Successfully edited Bucket Versioning."
      returnTo={`${bucketPath(name)}?tab=properties`}
    >
      {(error) => (
        <SpaceBetween size="m">
          <FormField label="Bucket Versioning" errorText={error}>
            <RadioGroup
              value={status ?? null}
              onChange={({ detail }) => setStatus(detail.value as 'Enabled' | 'Suspended')}
              items={[
                {
                  value: 'Suspended',
                  label: 'Suspend',
                  description: 'Stops creating versions. Existing versions are kept.',
                  disabled: !current,
                },
                { value: 'Enabled', label: 'Enable' },
              ]}
            />
          </FormField>
          {!current && (
            <Alert type="info">
              Versioning is off. Once enabled, it can be suspended but never turned off again.
            </Alert>
          )}
        </SpaceBetween>
      )}
    </SettingForm>
  );
}
