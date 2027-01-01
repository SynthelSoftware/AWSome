import type { LifecycleRule } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import Table from '@cloudscape-design/components/table';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useUnsupportedReason } from '../../api.ts';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { formatDate } from '../../format.ts';
import { bucketPath, useBucket, useSetting } from './buckets.ts';

interface SectionProps<Data> {
  title: string;
  description?: string;
  query: UseQueryResult<Data>;
  /** Last part of the edit page's address. */
  edit: string;
  editText?: string;
  /** The operation the edit page needs. */
  operation: string;
  children: (data: Data) => ReactNode;
}

function Section<Data>(props: SectionProps<Data>) {
  const { title, description, query, edit, editText = 'Edit', operation, children } = props;
  const { name } = useBucket();
  const navigate = useNavigate();
  const unsupported = useUnsupportedReason('s3', operation);
  return (
    <Container
      header={
        <Header
          variant="h2"
          description={description}
          actions={
            <Button
              ariaLabel={`${editText} ${title}`}
              disabled={unsupported !== undefined}
              disabledReason={unsupported}
              onClick={() => void navigate(`${bucketPath(name)}/${edit}`)}
            >
              {editText}
            </Button>
          }
        >
          {title}
        </Header>
      }
    >
      {query.isError ? (
        <ErrorAlert
          header={`${title} could not be loaded`}
          error={query.error}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        />
      ) : query.isPending ? (
        <StatusIndicator type="loading">Loading</StatusIndicator>
      ) : (
        children(query.data)
      )}
    </Container>
  );
}

const Json = ({ value }: { value: unknown }) => (
  <Box variant="code">
    <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
      {JSON.stringify(value, null, 2)}
    </span>
  </Box>
);

const encryptionNames = {
  AES256: 'Server-side encryption with Amazon S3 managed keys (SSE-S3)',
  'aws:kms': 'Server-side encryption with AWS KMS keys (SSE-KMS)',
  'aws:kms:dsse': 'Dual-layer server-side encryption with AWS KMS keys (DSSE-KMS)',
};

export function PropertiesTab() {
  const { name, region, created } = useBucket();
  const arn = `arn:aws:s3:::${name}`;
  const versioning = useSetting('GetBucketVersioning');
  const tags = useSetting('GetBucketTagging');
  const encryption = useSetting('GetBucketEncryption');

  return (
    <SpaceBetween size="l">
      <Container header={<Header variant="h2">Bucket overview</Header>}>
        <KeyValuePairs
          columns={3}
          items={[
            { label: 'AWS Region', value: region },
            {
              label: 'Amazon Resource Name (ARN)',
              value: (
                <CopyToClipboard
                  variant="inline"
                  copyButtonAriaLabel="Copy ARN"
                  copySuccessText="ARN copied"
                  copyErrorText="The ARN could not be copied"
                  textToCopy={arn}
                />
              ),
            },
            { label: 'Creation date', value: formatDate(created) },
          ]}
        />
      </Container>
      <Section
        title="Bucket Versioning"
        description="Keeps every version of an object, so you can recover from mistakes."
        query={versioning}
        edit="versioning"
        operation="PutBucketVersioning"
      >
        {(data) => data?.Status ?? 'Disabled'}
      </Section>
      <Section title="Tags" query={tags} edit="tags" operation="PutBucketTagging">
        {(data) =>
          data?.TagSet?.length ? (
            <KeyValuePairs
              columns={3}
              items={data.TagSet.map(({ Key, Value }) => ({ label: Key, value: Value || '-' }))}
            />
          ) : (
            'No tags.'
          )
        }
      </Section>
      <Section
        title="Default encryption"
        description="Applies to new objects stored in this bucket."
        query={encryption}
        edit="encryption"
        operation="PutBucketEncryption"
      >
        {(data) => {
          const rule = data?.ServerSideEncryptionConfiguration?.Rules?.[0];
          const applied = rule?.ApplyServerSideEncryptionByDefault;
          if (!applied) return 'Not set.';
          return (
            <KeyValuePairs
              columns={3}
              items={[
                { label: 'Encryption type', value: encryptionNames[applied.SSEAlgorithm] },
                ...(applied.SSEAlgorithm === 'AES256'
                  ? []
                  : [
                      {
                        label: 'AWS KMS key',
                        value: applied.KMSMasterKeyID ?? 'AWS managed key (aws/s3)',
                      },
                    ]),
                { label: 'Bucket Key', value: rule.BucketKeyEnabled ? 'Enabled' : 'Disabled' },
              ]}
            />
          );
        }}
      </Section>
    </SpaceBetween>
  );
}

export function PermissionsTab() {
  const access = useSetting('GetPublicAccessBlock');
  const policy = useSetting('GetBucketPolicy');
  const cors = useSetting('GetBucketCors');
  const onOff = (on: boolean | undefined) => (
    <StatusIndicator type={on ? 'success' : 'warning'}>{on ? 'On' : 'Off'}</StatusIndicator>
  );

  return (
    <SpaceBetween size="l">
      <Section
        title="Block public access (bucket settings)"
        query={access}
        edit="public-access"
        operation="PutPublicAccessBlock"
      >
        {(data) => {
          const settings = data?.PublicAccessBlockConfiguration;
          return (
            <KeyValuePairs
              columns={2}
              items={[
                { label: 'Block new public ACLs', value: onOff(settings?.BlockPublicAcls) },
                { label: 'Ignore public ACLs', value: onOff(settings?.IgnorePublicAcls) },
                { label: 'Block new public policies', value: onOff(settings?.BlockPublicPolicy) },
                {
                  label: 'Restrict access through public policies',
                  value: onOff(settings?.RestrictPublicBuckets),
                },
              ]}
            />
          );
        }}
      </Section>
      <Section
        title="Bucket policy"
        description="JSON that grants access to the bucket and its objects."
        query={policy}
        edit="policy"
        operation="PutBucketPolicy"
      >
        {(data) => (data?.Policy ? <Json value={JSON.parse(data.Policy)} /> : 'No policy.')}
      </Section>
      <Section
        title="Cross-origin resource sharing (CORS)"
        description="Lets web pages from other origins use this bucket."
        query={cors}
        edit="cors"
        operation="PutBucketCors"
      >
        {(data) =>
          data?.CORSRules?.length ? <Json value={data.CORSRules} /> : 'No configuration.'
        }
      </Section>
    </SpaceBetween>
  );
}

function describeScope({ Filter: filter }: LifecycleRule): string {
  const scope = { ...filter, ...filter?.And };
  const tagCount = (filter?.Tag ? 1 : 0) + (filter?.And?.Tags?.length ?? 0);
  const parts = [
    scope.Prefix && `Prefix ${scope.Prefix}`,
    tagCount > 0 && `${tagCount} tag${tagCount === 1 ? '' : 's'}`,
    (scope.ObjectSizeGreaterThan !== undefined || scope.ObjectSizeLessThan !== undefined) &&
      'Object size',
  ].filter(Boolean);
  return parts.join(', ') || 'Entire bucket';
}

function describeActions(rule: LifecycleRule): string[] {
  const { Expiration, NoncurrentVersionExpiration, AbortIncompleteMultipartUpload } = rule;
  return [
    Expiration?.Days && `Expire current versions after ${Expiration.Days} days`,
    Expiration?.Date && `Expire current versions on ${formatDate(Expiration.Date)}`,
    Expiration?.ExpiredObjectDeleteMarker && 'Remove expired delete markers',
    ...(rule.Transitions ?? []).map(
      ({ StorageClass, Days, Date }) =>
        `Move to ${StorageClass} ${Date ? `on ${formatDate(Date)}` : `after ${Days ?? 0} days`}`,
    ),
    NoncurrentVersionExpiration &&
      `Delete noncurrent versions after ${NoncurrentVersionExpiration.NoncurrentDays} days`,
    ...(rule.NoncurrentVersionTransitions ?? []).map(
      ({ StorageClass, NoncurrentDays }) =>
        `Move noncurrent versions to ${StorageClass} after ${NoncurrentDays} days`,
    ),
    AbortIncompleteMultipartUpload &&
      `Delete incomplete uploads after ${AbortIncompleteMultipartUpload.DaysAfterInitiation} days`,
  ].filter((text): text is string => Boolean(text));
}

export function ManagementTab() {
  const { name } = useBucket();
  const navigate = useNavigate();
  const lifecycle = useSetting('GetBucketLifecycleConfiguration');
  const create = (
    <Button onClick={() => void navigate(`${bucketPath(name)}/create-lifecycle-rule`)}>
      Create lifecycle rule
    </Button>
  );
  return (
    <Section
      title="Lifecycle rules"
      description="Move or delete objects automatically as they age."
      query={lifecycle}
      edit="lifecycle"
      editText="Edit as JSON"
      operation="PutBucketLifecycleConfiguration"
    >
      {(data) => (
        <SpaceBetween size="s">
          <Table
            variant="embedded"
            ariaLabels={{ tableLabel: 'Lifecycle rules' }}
            items={data?.Rules ?? []}
            empty="No lifecycle rules."
            columnDefinitions={[
              { id: 'name', header: 'Name', cell: ({ ID }) => ID ?? '-', isRowHeader: true },
              { id: 'status', header: 'Status', cell: ({ Status }) => Status },
              { id: 'scope', header: 'Scope', cell: describeScope },
              {
                id: 'actions',
                header: 'Actions',
                cell: (rule) => describeActions(rule).map((text) => <div key={text}>{text}</div>),
              },
            ]}
          />
          {create}
        </SpaceBetween>
      )}
    </Section>
  );
}
