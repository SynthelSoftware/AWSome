import FormField from '@cloudscape-design/components/form-field';
import Input from '@cloudscape-design/components/input';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { bucketPath, useBucket } from './buckets.ts';
import { SettingForm } from './SettingForm.tsx';

export function CreateFolder() {
  const { name } = useBucket();
  const prefix = useSearchParams()[0].get('prefix') ?? '';
  const [folder, setFolder] = useState('');
  return (
    <SettingForm
      title="Create folder"
      description="A folder groups objects whose names start with the same text."
      operation="PutObject"
      submitText="Create folder"
      input={
        !folder
          ? 'Enter a folder name.'
          : folder.includes('/')
            ? 'A folder name cannot contain "/".'
            : { Bucket: name, Key: `${prefix}${folder}/` }
      }
      success={`Successfully created folder "${folder}".`}
      returnTo={`${bucketPath(name)}?${new URLSearchParams({ prefix })}`}
    >
      {(error) => (
        <FormField
          label="Folder name"
          description={`Destination: s3://${name}/${prefix}`}
          errorText={error}
        >
          <Input value={folder} onChange={({ detail }) => setFolder(detail.value)} />
        </FormField>
      )}
    </SettingForm>
  );
}
