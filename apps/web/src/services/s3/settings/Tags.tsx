import type { Tag } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import { useState } from 'react';
import { TagEditor } from '../../../TagEditor.tsx';
import { bucketPath, useBucket } from '../buckets.ts';
import { SettingForm } from '../SettingForm.tsx';
import { LoadSetting } from './LoadSetting.tsx';

export const EditTags = () => (
  <LoadSetting operation="GetBucketTagging">
    {(data) => <TagsForm current={data?.TagSet ?? []} />}
  </LoadSetting>
);

function TagsForm({ current }: { current: Tag[] }) {
  const { name } = useBucket();
  const [tags, setTags] = useState(current);
  return (
    <SettingForm
      title="Edit bucket tags"
      operation="PutBucketTagging"
      input={{ Bucket: name, Tagging: { TagSet: tags } }}
      success="Successfully edited tags."
      returnTo={`${bucketPath(name)}?tab=properties`}
    >
      {(error) => (
        <FormField label="Tags" errorText={error} stretch>
          <TagEditor tags={tags} limit={50} onChange={setTags} />
        </FormField>
      )}
    </SettingForm>
  );
}
