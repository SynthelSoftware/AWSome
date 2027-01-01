import Alert from '@cloudscape-design/components/alert';
import Button from '@cloudscape-design/components/button';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useQuery } from '@tanstack/react-query';
import { Outlet, useNavigate, useParams } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { useRegion } from '../../preferences.ts';
import { bucketsKey, findBucket, type Bucket } from './buckets.ts';

/** Loads the bucket once for all its pages. They must use its own region, not the selected one. */
export function BucketLayout() {
  const name = useParams().bucket!;
  const navigate = useNavigate();
  const [region] = useRegion();
  const bucket = useQuery({
    queryKey: [...bucketsKey, name],
    queryFn: ({ signal }) => findBucket(region!, name, signal),
    enabled: region !== undefined,
  });

  if (bucket.data) return <Outlet key={name} context={bucket.data satisfies Bucket} />;
  if (bucket.isError) {
    return (
      <ErrorAlert
        header="The bucket could not be loaded"
        error={bucket.error}
        action={<Button onClick={() => void bucket.refetch()}>Retry</Button>}
      />
    );
  }
  if (bucket.isPending) return <StatusIndicator type="loading">Loading bucket</StatusIndicator>;
  return (
    <Alert
      type="warning"
      header="This bucket does not exist"
      action={<Button onClick={() => void navigate('/s3/buckets')}>Back to buckets</Button>}
    >
      There is no bucket named "{name}". It may already have been deleted.
    </Alert>
  );
}
