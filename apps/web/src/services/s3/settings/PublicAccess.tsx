import type { PublicAccessBlock } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Checkbox from '@cloudscape-design/components/checkbox';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { bucketPath, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

const options: { id: keyof PublicAccessBlock; label: string; description: string }[] = [
  {
    id: 'BlockPublicAcls',
    label: 'Block public access granted through new access control lists (ACLs)',
    description: 'Refuses new ACLs that would make the bucket or its objects public.',
  },
  {
    id: 'IgnorePublicAcls',
    label: 'Block public access granted through any access control lists (ACLs)',
    description: 'Ignores public access that existing ACLs grant.',
  },
  {
    id: 'BlockPublicPolicy',
    label: 'Block public access granted through new public bucket policies',
    description: 'Refuses new policies that would make the bucket public.',
  },
  {
    id: 'RestrictPublicBuckets',
    label: 'Block public and cross-account access through any public bucket policies',
    description: 'Ignores public access that an existing policy grants.',
  },
];

export const EditPublicAccess = () => (
  <LoadSetting operation="GetPublicAccessBlock">
    {(data) => <PublicAccessForm current={data?.PublicAccessBlockConfiguration ?? {}} />}
  </LoadSetting>
);

function PublicAccessForm({ current }: { current: Partial<PublicAccessBlock> }) {
  const { name } = useBucket();
  const [settings, setSettings] = useState<PublicAccessBlock>({
    BlockPublicAcls: false,
    IgnorePublicAcls: false,
    BlockPublicPolicy: false,
    RestrictPublicBuckets: false,
    ...current,
  });
  const count = Object.values(settings).filter(Boolean).length;

  return (
    <SettingForm
      title="Edit Block public access (bucket settings)"
      operation="PutPublicAccessBlock"
      input={{ Bucket: name, PublicAccessBlockConfiguration: settings }}
      success="Successfully edited Block Public Access settings."
      returnTo={`${bucketPath(name)}?tab=permissions`}
    >
      {() => (
        <SpaceBetween size="m">
          <Checkbox
            checked={count === options.length}
            indeterminate={count > 0 && count < options.length}
            onChange={({ detail }) =>
              setSettings({
                BlockPublicAcls: detail.checked,
                IgnorePublicAcls: detail.checked,
                BlockPublicPolicy: detail.checked,
                RestrictPublicBuckets: detail.checked,
              })
            }
          >
            <b>Block all public access</b>
          </Checkbox>
          <Box padding={{ left: 'l' }}>
            <SpaceBetween size="s">
              {options.map(({ id, label, description }) => (
                <Checkbox
                  key={id}
                  checked={settings[id]}
                  description={description}
                  onChange={({ detail }) => setSettings({ ...settings, [id]: detail.checked })}
                >
                  {label}
                </Checkbox>
              ))}
            </SpaceBetween>
          </Box>
          {count < options.length && (
            <Alert type="warning">
              On real AWS, turning any of these off can make the bucket and its objects public.
            </Alert>
          )}
        </SpaceBetween>
      )}
    </SettingForm>
  );
}
