import { regions } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import { useNavigate } from 'react-router';
import { formatDate } from '../../format.ts';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { bucketPath, useBuckets } from './buckets.ts';

export function BucketList() {
  const navigate = useNavigate();
  return (
    <ResourceTable
      id="s3.buckets"
      fullPage
      title="General purpose buckets"
      description="Buckets are containers for data stored in S3."
      singular="bucket"
      plural="buckets"
      query={useBuckets()}
      keyOf={({ name }) => name}
      nameOf={({ name }) => name}
      // Selecting one bucket at a time matches the AWS console.
      selection="single"
      columns={[
        {
          id: 'name',
          header: 'Name',
          cell: ({ name }) => <PageLink href={bucketPath(name)}>{name}</PageLink>,
          sortingField: 'name',
        },
        {
          id: 'region',
          header: 'AWS Region',
          cell: ({ region }) =>
            `${regions.find(({ id }) => id === region)?.name ?? ''} ${region}`.trim() || '-',
          sortingField: 'region',
        },
        {
          id: 'created',
          header: 'Creation date',
          cell: ({ created }) => formatDate(created),
          sortingField: 'created',
        },
      ]}
      actions={([bucket]) => (
        <>
          <CopyToClipboard
            copyButtonText="Copy ARN"
            copySuccessText="ARN copied"
            copyErrorText="The ARN could not be copied"
            textToCopy={`arn:aws:s3:::${bucket?.name ?? ''}`}
            disabled={!bucket}
          />
          {['Empty', 'Delete'].map((action) => (
            <Button
              key={action}
              disabled={!bucket}
              onClick={() =>
                bucket && void navigate(`${bucketPath(bucket.name)}/${action.toLowerCase()}`)
              }
            >
              {action}
            </Button>
          ))}
          <Button variant="primary" onClick={() => void navigate('/s3/create-bucket')}>
            Create bucket
          </Button>
        </>
      )}
    />
  );
}
