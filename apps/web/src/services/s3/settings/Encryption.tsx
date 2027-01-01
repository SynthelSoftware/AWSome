import type { EncryptionRule } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import RadioGroup from '@cloudscape-design/components/radio-group';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState } from 'react';
import { bucketPath, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

type Algorithm = EncryptionRule['ApplyServerSideEncryptionByDefault']['SSEAlgorithm'];

export const EditEncryption = () => (
  <LoadSetting operation="GetBucketEncryption">
    {(data) => <EncryptionForm current={data?.ServerSideEncryptionConfiguration?.Rules?.[0]} />}
  </LoadSetting>
);

function EncryptionForm({ current }: { current: EncryptionRule | undefined }) {
  const { name } = useBucket();
  const applied = current?.ApplyServerSideEncryptionByDefault;
  const [algorithm, setAlgorithm] = useState<Algorithm>(applied?.SSEAlgorithm ?? 'AES256');
  const [key, setKey] = useState(applied?.KMSMasterKeyID ?? '');
  const [bucketKey, setBucketKey] = useState(current?.BucketKeyEnabled ?? false);
  const usesKms = algorithm !== 'AES256';

  const rule: EncryptionRule = {
    ...current, // Keeps settings this form does not show.
    ApplyServerSideEncryptionByDefault: {
      SSEAlgorithm: algorithm,
      ...(usesKms && key.trim() && { KMSMasterKeyID: key.trim() }),
    },
    // Bucket Keys do not apply to dual-layer encryption.
    BucketKeyEnabled: algorithm !== 'aws:kms:dsse' && bucketKey,
  };

  return (
    <SettingForm
      title="Edit default encryption"
      description="Applies to new objects stored in this bucket."
      operation="PutBucketEncryption"
      input={{ Bucket: name, ServerSideEncryptionConfiguration: { Rules: [rule] } }}
      success="Successfully edited default encryption."
      returnTo={`${bucketPath(name)}?tab=properties`}
    >
      {(error) => (
        <SpaceBetween size="l">
          <FormField label="Encryption type" errorText={error}>
            <RadioGroup
              value={algorithm}
              onChange={({ detail }) => setAlgorithm(detail.value as Algorithm)}
              items={[
                {
                  value: 'AES256',
                  label: 'Server-side encryption with Amazon S3 managed keys (SSE-S3)',
                },
                {
                  value: 'aws:kms',
                  label: 'Server-side encryption with AWS Key Management Service keys (SSE-KMS)',
                },
                {
                  value: 'aws:kms:dsse',
                  label: 'Dual-layer server-side encryption with AWS KMS keys (DSSE-KMS)',
                },
              ]}
            />
          </FormField>
          {usesKms && (
            <FormField
              label="AWS KMS key ARN - optional"
              description="Leave empty to use the AWS managed key (aws/s3)."
              constraintText="Floci does not check that the key exists."
            >
              <Input value={key} onChange={({ detail }) => setKey(detail.value)} />
            </FormField>
          )}
          {algorithm !== 'aws:kms:dsse' && (
            <FormField label="Bucket Key" description="Reduces calls to AWS KMS for SSE-KMS.">
              <RadioGroup
                value={bucketKey ? 'on' : 'off'}
                onChange={({ detail }) => setBucketKey(detail.value === 'on')}
                items={[
                  { value: 'off', label: 'Disable' },
                  { value: 'on', label: 'Enable' },
                ]}
              />
            </FormField>
          )}
        </SpaceBetween>
      )}
    </SettingForm>
  );
}
