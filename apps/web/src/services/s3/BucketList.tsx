import { regions } from '@awsome/shared';
import { useCollection } from '@cloudscape-design/collection-hooks';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import CollectionPreferences from '@cloudscape-design/components/collection-preferences';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import Link from '@cloudscape-design/components/link';
import Pagination from '@cloudscape-design/components/pagination';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Table, { type TableProps } from '@cloudscape-design/components/table';
import TextFilter from '@cloudscape-design/components/text-filter';
import { useNavigate } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { formatDate } from '../../format.ts';
import { usePreference } from '../../preferences.ts';
import { bucketPath, useBuckets, type Bucket } from './buckets.ts';

const columns: (TableProps.ColumnDefinition<Bucket> & { id: string; header: string })[] = [
  {
    id: 'name',
    header: 'Name',
    cell: ({ name }) => <BucketLink name={name} />,
    sortingField: 'name',
    isRowHeader: true,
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
];
function BucketLink({ name }: { name: string }) {
  const navigate = useNavigate();
  return (
    <Link
      href={bucketPath(name)}
      onFollow={(event) => {
        event.preventDefault();
        void navigate(bucketPath(name));
      }}
    >
      {name}
    </Link>
  );
}
const pageSizes = [10, 25, 50, 100];

export function BucketList() {
  const navigate = useNavigate();
  const buckets = useBuckets();
  const [storedSize, setPageSize] = usePreference('s3.buckets.pageSize');
  const [storedHidden, setHidden] = usePreference('s3.buckets.hidden');
  const pageSize = pageSizes.find((size) => String(size) === storedSize) ?? 25;
  const hidden = storedHidden?.split(',') ?? [];

  const create = (
    <Button variant="primary" onClick={() => void navigate('/s3/create-bucket')}>
      Create bucket
    </Button>
  );
  const { items, filteredItemsCount, collectionProps, filterProps, paginationProps, actions } =
    useCollection(buckets.data ?? [], {
      filtering: {
        fields: ['name'],
        empty: (
          <Box textAlign="center" color="inherit">
            <b>No buckets</b>
            <Box variant="p" color="inherit">
              You don't have any buckets.
            </Box>
          </Box>
        ),
      },
      pagination: { pageSize },
      sorting: { defaultState: { sortingColumn: columns[0]! } },
      selection: { trackBy: 'name' },
    });
  const noMatch = (
    <Box textAlign="center" color="inherit">
      <b>No matches</b>
      <Box variant="p" color="inherit">
        No bucket name contains this text.
      </Box>
      <Button onClick={() => actions.setFiltering('')}>Clear filter</Button>
    </Box>
  );
  const selected = collectionProps.selectedItems?.[0];

  return (
    <SpaceBetween size="m">
      {buckets.isError && (
        <ErrorAlert
          header="Buckets could not be loaded"
          error={buckets.error}
          action={<Button onClick={() => void buckets.refetch()}>Retry</Button>}
        >
          {buckets.data && 'The list below may be out of date.'}
        </ErrorAlert>
      )}
      <Table
        {...collectionProps}
        variant="full-page"
        // Selecting one bucket at a time matches the AWS console.
        selectionType="single"
        items={items}
        loading={buckets.isPending && !buckets.isError}
        loadingText="Loading buckets"
        empty={
          buckets.isError
            ? 'The list is not available.'
            : filterProps.filteringText
              ? noMatch
              : collectionProps.empty
        }
        columnDefinitions={columns}
        columnDisplay={columns.map(({ id }) => ({ id, visible: !hidden.includes(id) }))}
        ariaLabels={{
          tableLabel: 'General purpose buckets',
          selectionGroupLabel: 'Bucket selection',
          itemSelectionLabel: (_, { name }) => `Select ${name}`,
        }}
        header={
          <Header
            variant="awsui-h1-sticky"
            counter={buckets.data && `(${buckets.data.length})`}
            description="Buckets are containers for data stored in S3."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh"
                  loading={buckets.isFetching}
                  onClick={() => void buckets.refetch()}
                />
                <CopyToClipboard
                  copyButtonText="Copy ARN"
                  copySuccessText="ARN copied"
                  copyErrorText="The ARN could not be copied"
                  textToCopy={`arn:aws:s3:::${selected?.name ?? ''}`}
                  disabled={!selected}
                />
                <Button
                  disabled={!selected}
                  onClick={() => selected && void navigate(`${bucketPath(selected.name)}/empty`)}
                >
                  Empty
                </Button>
                <Button
                  disabled={!selected}
                  onClick={() => selected && void navigate(`${bucketPath(selected.name)}/delete`)}
                >
                  Delete
                </Button>
                {create}
              </SpaceBetween>
            }
          >
            General purpose buckets
          </Header>
        }
        filter={
          <TextFilter
            {...filterProps}
            filteringPlaceholder="Find buckets by name"
            filteringAriaLabel="Find buckets by name"
            filteringClearAriaLabel="Clear filter"
            countText={`${filteredItemsCount} ${filteredItemsCount === 1 ? 'match' : 'matches'}`}
          />
        }
        pagination={
          <Pagination
            {...paginationProps}
            ariaLabels={{
              paginationLabel: 'Bucket pages',
              nextPageLabel: 'Next page',
              previousPageLabel: 'Previous page',
              pageLabel: (page) => `Page ${page}`,
            }}
          />
        }
        preferences={
          <CollectionPreferences
            title="Preferences"
            confirmLabel="Confirm"
            cancelLabel="Cancel"
            preferences={{
              pageSize,
              contentDisplay: columns.map(({ id }) => ({ id, visible: !hidden.includes(id) })),
            }}
            pageSizePreference={{
              title: 'Page size',
              options: pageSizes.map((value) => ({ value, label: `${value} buckets` })),
            }}
            contentDisplayPreference={{
              title: 'Columns',
              options: columns.map(({ id, header }) => ({
                id,
                label: header,
                alwaysVisible: id === 'name',
              })),
            }}
            onConfirm={({ detail }) => {
              setPageSize(String(detail.pageSize ?? pageSize));
              setHidden(
                (detail.contentDisplay ?? [])
                  .filter(({ visible }) => !visible)
                  .map(({ id }) => id)
                  .join(','),
              );
            }}
          />
        }
      />
    </SpaceBetween>
  );
}
