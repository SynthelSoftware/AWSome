import type { Tag } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import FormField from '@cloudscape-design/components/form-field';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { TagEditor } from '../../TagEditor.tsx';
import { bucketPath, callS3, useBucket } from './buckets.ts';
import { objectTagsKey } from './ObjectDetail.tsx';
import { SettingForm } from './SettingForm.tsx';

export function ObjectTags() {
  const { name, region } = useBucket();
  const key = useSearchParams()[0].get('key') ?? '';
  const tags = useQuery({
    queryKey: objectTagsKey(name, key),
    queryFn: ({ signal }) => callS3('GetObjectTagging', region, { Bucket: name, Key: key }, signal),
  });
  if (tags.isError) {
    return (
      <ErrorAlert
        header="The current tags could not be loaded"
        error={tags.error}
        action={<Button onClick={() => void tags.refetch()}>Retry</Button>}
      />
    );
  }
  if (!tags.data || !tags.isFetchedAfterMount) {
    return <StatusIndicator type="loading">Loading current tags</StatusIndicator>;
  }
  return <ObjectTagsForm objectKey={key} current={tags.data.TagSet ?? []} />;
}

function ObjectTagsForm({ objectKey, current }: { objectKey: string; current: Tag[] }) {
  const { name } = useBucket();
  const [tags, setTags] = useState(current);
  return (
    <SettingForm
      title="Edit object tags"
      description={`s3://${name}/${objectKey}`}
      operation="PutObjectTagging"
      input={{ Bucket: name, Key: objectKey, Tagging: { TagSet: tags } }}
      success="Successfully edited tags."
      returnTo={`${bucketPath(name)}/object?${new URLSearchParams({ key: objectKey })}`}
    >
      {(error) => (
        <FormField label="Tags" errorText={error} stretch>
          <TagEditor tags={tags} limit={10} onChange={setTags} />
        </FormField>
      )}
    </SettingForm>
  );
}
