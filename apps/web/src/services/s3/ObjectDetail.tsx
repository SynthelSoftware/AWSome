import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { bucketPath, callS3, useBucket } from './buckets.ts';
import { DeleteObjectsModal } from './DeleteObjectsModal.tsx';
import { downloadObject, objectsKey } from './objects.ts';

export const objectTagsKey = (bucket: string, key: string) => [...objectsKey(bucket), 'tags', key];

export function ObjectDetail() {
  const bucket = useBucket();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const key = params.get('key') ?? '';
  const versionId = params.get('versionId') ?? undefined;
  const [deleting, setDeleting] = useState(false);
  const parent = key.slice(0, key.lastIndexOf('/', key.length - 2) + 1);
  const address = { Bucket: bucket.name, Key: key };

  const object = useQuery({
    queryKey: [...objectsKey(bucket.name), 'head', key, versionId],
    queryFn: ({ signal }) =>
      callS3(
        'HeadObject',
        bucket.region,
        { ...address, ...(versionId && { VersionId: versionId }) },
        signal,
      ),
  });
  const tags = useQuery({
    queryKey: objectTagsKey(bucket.name, key),
    queryFn: ({ signal }) => callS3('GetObjectTagging', bucket.region, address, signal),
    // Tags are shown for the current version only.
    enabled: !versionId,
  });
  const download = useMutation({ mutationFn: () => downloadObject(bucket, key, versionId) });

  const copy = (what: string, text: string) => (
    <CopyToClipboard
      variant="inline"
      copyButtonAriaLabel={`Copy ${what}`}
      copySuccessText={`${what} copied`}
      copyErrorText={`The ${what} could not be copied`}
      textToCopy={text}
    />
  );

  return (
    <ContentLayout
      header={
        <Header
          variant="h1"
          actions={
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                disabled={!object.data}
                loading={download.isPending}
                onClick={() => download.mutate()}
              >
                Download
              </Button>
              <Button disabled={!object.data} onClick={() => setDeleting(true)}>
                Delete
              </Button>
            </SpaceBetween>
          }
        >
          {key.slice(parent.length)}
        </Header>
      }
    >
      <SpaceBetween size="l">
        {download.isError && (
          <ErrorAlert header="The object could not be downloaded" error={download.error} />
        )}
        {object.isError && (
          <ErrorAlert
            header="The object could not be loaded"
            error={object.error}
            action={<Button onClick={() => void object.refetch()}>Retry</Button>}
          >
            It may have been deleted.
          </ErrorAlert>
        )}
        {object.isPending && <StatusIndicator type="loading">Loading object</StatusIndicator>}
        {object.data && (
          <Container header={<Header variant="h2">Object overview</Header>}>
            <KeyValuePairs
              columns={3}
              items={[
                { label: 'Size', value: formatBytes(object.data.ContentLength) },
                { label: 'Type', value: object.data.ContentType ?? '-' },
                { label: 'Last modified', value: formatDate(object.data.LastModified) },
                { label: 'Storage class', value: object.data.StorageClass ?? 'STANDARD' },
                { label: 'Encryption', value: object.data.ServerSideEncryption ?? '-' },
                { label: 'Version ID', value: object.data.VersionId ?? '-' },
                { label: 'S3 URI', value: copy('S3 URI', `s3://${bucket.name}/${key}`) },
                { label: 'ARN', value: copy('ARN', `arn:aws:s3:::${bucket.name}/${key}`) },
                {
                  label: 'Entity tag (ETag)',
                  value: copy('ETag', (object.data.ETag ?? '').replaceAll('"', '')),
                },
              ]}
            />
          </Container>
        )}
        {object.data && !versionId && (
          <Container
            header={
              <Header
                variant="h2"
                actions={
                  <Button
                    ariaLabel="Edit tags"
                    onClick={() =>
                      void navigate(
                        `${bucketPath(bucket.name)}/object-tags?${new URLSearchParams({ key })}`,
                      )
                    }
                  >
                    Edit
                  </Button>
                }
              >
                Tags
              </Header>
            }
          >
            {tags.isError ? (
              <ErrorAlert header="Tags could not be loaded" error={tags.error} />
            ) : tags.isPending ? (
              <StatusIndicator type="loading">Loading</StatusIndicator>
            ) : tags.data.TagSet?.length ? (
              <KeyValuePairs
                columns={3}
                items={tags.data.TagSet.map(({ Key, Value }) => ({
                  label: Key,
                  value: Value || '-',
                }))}
              />
            ) : (
              'No tags.'
            )}
          </Container>
        )}
      </SpaceBetween>
      {deleting && (
        <DeleteObjectsModal
          rows={[{ id: key, kind: 'object', key, versionId }]}
          onClose={(finished) => {
            setDeleting(false);
            if (finished) {
              void navigate(
                `${bucketPath(bucket.name)}?${new URLSearchParams({ prefix: parent })}`,
              );
            }
          }}
        />
      )}
    </ContentLayout>
  );
}
