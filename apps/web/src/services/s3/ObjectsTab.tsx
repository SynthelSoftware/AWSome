import { useCollection } from '@cloudscape-design/collection-hooks';
import Box from '@cloudscape-design/components/box';
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group';
import Button from '@cloudscape-design/components/button';
import CollectionPreferences from '@cloudscape-design/components/collection-preferences';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import Link from '@cloudscape-design/components/link';
import Pagination from '@cloudscape-design/components/pagination';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Table, { type TableProps } from '@cloudscape-design/components/table';
import TextFilter from '@cloudscape-design/components/text-filter';
import Toggle from '@cloudscape-design/components/toggle';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { formatBytes, formatDate } from '../../format.ts';
import { usePreference } from '../../preferences.ts';
import { bucketPath, callS3, useBucket } from './buckets.ts';
import { DeleteObjectsModal } from './DeleteObjectsModal.tsx';
import { downloadObject, objectsKey } from './objects.ts';

export interface Row {
  /** Unique in the table: a key can appear once for each version. */
  id: string;
  kind: 'folder' | 'object' | 'marker';
  key: string;
  size?: number | undefined;
  modified?: string | undefined;
  storageClass?: string | undefined;
  versionId?: string | undefined;
  isLatest?: boolean | undefined;
}

interface Page {
  rows: Row[];
  next?: { ContinuationToken: string } | { KeyMarker: string; VersionIdMarker?: string };
}

const pageSizes = [25, 50, 100, 300];

export function ObjectsTab() {
  const [params] = useSearchParams();
  const [versions, setVersions] = useState(false);
  const prefix = params.get('prefix') ?? '';
  // A new key resets the filter, the selection and the page number.
  return (
    <ObjectTable
      key={`${prefix}|${versions}`}
      prefix={prefix}
      versions={versions}
      onVersionsChange={setVersions}
    />
  );
}

function useObjects(prefix: string, versions: boolean) {
  const { name, region } = useBucket();
  return useInfiniteQuery({
    queryKey: [...objectsKey(name), { prefix, versions }],
    initialPageParam: {} as NonNullable<Page['next']> | Record<string, never>,
    queryFn: async ({ pageParam, signal }): Promise<Page> => {
      const input = { Bucket: name, Prefix: prefix, Delimiter: '/' as const, ...pageParam };
      if (versions) {
        const page = await callS3('ListObjectVersions', region, input, signal);
        const versionRows = [
          ...(page.Versions ?? []).map((item) => ({ ...item, kind: 'object' as const })),
          ...(page.DeleteMarkers ?? []).map((item) => ({ ...item, kind: 'marker' as const })),
        ].map((item): Row => ({
          ...toRow(item),
          id: `${item.Key}|${item.VersionId}`,
          kind: item.kind,
          versionId: item.VersionId,
          isLatest: item.IsLatest,
        }));
        // The answer has versions and delete markers apart. Newest first within each name.
        versionRows.sort(
          (a, b) =>
            compareKeys(a.key, b.key) ||
            Number(b.isLatest) - Number(a.isLatest) ||
            (b.modified ?? '').localeCompare(a.modified ?? ''),
        );
        return {
          rows: [...folders(page.CommonPrefixes), ...versionRows],
          ...(page.IsTruncated &&
            page.NextKeyMarker && {
              next: {
                KeyMarker: page.NextKeyMarker,
                ...(page.NextVersionIdMarker && { VersionIdMarker: page.NextVersionIdMarker }),
              },
            }),
        };
      }
      const page = await callS3('ListObjectsV2', region, input, signal);
      return {
        rows: [...folders(page.CommonPrefixes), ...(page.Contents ?? []).map(toRow)].filter(
          // The folder's own placeholder object is not one of its contents.
          ({ key, kind }) => kind === 'folder' || key !== prefix,
        ),
        ...(page.NextContinuationToken && {
          next: { ContinuationToken: page.NextContinuationToken },
        }),
      };
    },
    getNextPageParam: (page) => page.next,
  });
}

// S3 orders keys by their bytes, which plain comparison matches closely and locale rules do not.
const compareKeys = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

const folders = (prefixes: { Prefix?: string }[] = []): Row[] =>
  prefixes.map(({ Prefix = '' }) => ({ id: Prefix, kind: 'folder', key: Prefix }));

const toRow = (item: {
  Key?: string;
  Size?: number;
  LastModified?: string;
  StorageClass?: string;
}): Row => ({
  id: item.Key ?? '',
  kind: 'object',
  key: item.Key ?? '',
  size: item.Size,
  modified: item.LastModified,
  storageClass: item.StorageClass,
});

function typeOf({ kind, key }: Row): string {
  if (kind === 'folder') return 'Folder';
  if (kind === 'marker') return 'Delete marker';
  const name = key.split('/').at(-1) ?? '';
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1) : '-';
}

interface TableInput {
  prefix: string;
  versions: boolean;
  onVersionsChange: (versions: boolean) => void;
}

function ObjectTable({ prefix, versions, onVersionsChange }: TableInput) {
  const bucket = useBucket();
  const navigate = useNavigate();
  const base = bucketPath(bucket.name);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [deleting, setDeleting] = useState<Row[]>();
  const [storedSize, setPageSize] = usePreference('s3.objects.pageSize');
  const pageSize = pageSizes.find((size) => String(size) === storedSize) ?? 50;
  const objects = useObjects(prefix + search, versions);
  const rows = objects.data?.pages.flatMap((page) => page.rows) ?? [];
  const download = useMutation({
    mutationFn: ({ key, versionId }: Row) => downloadObject(bucket, key, versionId),
  });

  const folderPath = (path: string) => `${base}?${new URLSearchParams({ prefix: path })}`;
  const follow = (href: string) => (event: CustomEvent) => {
    event.preventDefault();
    void navigate(href);
  };
  const target = ({ kind, key, versionId }: Row) =>
    kind === 'folder'
      ? folderPath(key)
      : `${base}/object?${new URLSearchParams({ key, ...(versionId && { versionId }) })}`;

  // Sorting a part of the objects would mislead, so it waits until all of them are loaded.
  const sortable = !objects.hasNextPage;
  const column = (
    id: string,
    header: string,
    cell: (row: Row) => React.ReactNode,
    value: (row: Row) => string | number,
  ): TableProps.ColumnDefinition<Row> => ({
    id,
    header,
    cell,
    ...(sortable && {
      sortingComparator: (a, b) => {
        const [x, y] = [value(a), value(b)];
        return x < y ? -1 : x > y ? 1 : 0;
      },
    }),
  });
  const columns: TableProps.ColumnDefinition<Row>[] = [
    {
      ...column(
        'name',
        'Name',
        (row) => {
          const label = row.key.slice(prefix.length) || row.key;
          return row.kind === 'marker' ? (
            label
          ) : (
            <Link href={target(row)} onFollow={follow(target(row))}>
              {label}
            </Link>
          );
        },
        (row) => row.key,
      ),
      isRowHeader: true,
    },
    column('type', 'Type', typeOf, typeOf),
    ...(versions
      ? [
          column(
            'version',
            'Version ID',
            ({ versionId, isLatest }) =>
              versionId ? `${versionId}${isLatest ? ' (current)' : ''}` : '-',
            ({ versionId }) => versionId ?? '',
          ),
        ]
      : []),
    column(
      'modified',
      'Last modified',
      ({ modified }) => formatDate(modified),
      ({ modified }) => modified ?? '',
    ),
    column(
      'size',
      'Size',
      ({ size }) => formatBytes(size),
      ({ size }) => size ?? -1,
    ),
    column(
      'class',
      'Storage class',
      ({ storageClass }) => storageClass ?? '-',
      ({ storageClass }) => storageClass ?? '',
    ),
  ];

  const { items, collectionProps, paginationProps, actions } = useCollection(rows, {
    pagination: { pageSize },
    sorting: {},
    selection: { trackBy: 'id', keepSelection: true },
  });
  const selected = collectionProps.selectedItems ?? [];
  const single = selected.length === 1 ? selected[0] : undefined;
  const file = single?.kind === 'object' ? single : undefined;
  const parts = prefix.split('/').filter(Boolean);

  return (
    <SpaceBetween size="m">
      {objects.isError && (
        <ErrorAlert
          header="Objects could not be loaded"
          error={objects.error}
          action={<Button onClick={() => void objects.refetch()}>Retry</Button>}
        />
      )}
      {download.isError && (
        <ErrorAlert header="The object could not be downloaded" error={download.error} />
      )}
      {parts.length > 0 && (
        <BreadcrumbGroup
          ariaLabel="Folders"
          items={[
            { text: bucket.name, href: base },
            ...parts.map((part, index) => ({
              text: part,
              href: folderPath(`${parts.slice(0, index + 1).join('/')}/`),
            })),
          ]}
          onFollow={(event) => {
            event.preventDefault();
            void navigate(event.detail.href);
          }}
        />
      )}
      <Table
        {...collectionProps}
        variant="container"
        selectionType="multi"
        items={items}
        loading={objects.isPending}
        loadingText="Loading objects"
        columnDefinitions={columns}
        empty={
          objects.isError ? (
            'The list is not available.'
          ) : (
            <Box textAlign="center" color="inherit">
              <b>{search ? 'No matches' : 'No objects'}</b>
              <Box variant="p" color="inherit">
                {search
                  ? 'No name here starts with this text.'
                  : prefix
                    ? "You don't have any objects in this folder."
                    : "You don't have any objects in this bucket."}
              </Box>
            </Box>
          )
        }
        ariaLabels={{
          tableLabel: 'Objects',
          selectionGroupLabel: 'Object selection',
          allItemsSelectionLabel: () => 'Select all on this page',
          itemSelectionLabel: (_, { key, versionId }) =>
            `Select ${key}${versionId ? ` version ${versionId}` : ''}`,
        }}
        header={
          <Header
            variant="h2"
            counter={objects.data && `(${rows.length}${objects.hasNextPage ? '+' : ''})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  ariaLabel="Refresh"
                  loading={objects.isFetching}
                  onClick={() => void objects.refetch()}
                />
                <CopyToClipboard
                  copyButtonText="Copy S3 URI"
                  copySuccessText="S3 URI copied"
                  copyErrorText="The S3 URI could not be copied"
                  textToCopy={`s3://${bucket.name}/${single?.key ?? ''}`}
                  disabled={!single}
                />
                <Button
                  disabled={!file}
                  loading={download.isPending}
                  onClick={() => file && download.mutate(file)}
                >
                  Download
                </Button>
                <Button disabled={!selected.length} onClick={() => setDeleting([...selected])}>
                  Delete
                </Button>
                <Button
                  onClick={() =>
                    void navigate(`${base}/create-folder?${new URLSearchParams({ prefix })}`)
                  }
                >
                  Create folder
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void navigate(`${base}/upload?${new URLSearchParams({ prefix })}`)}
                >
                  Upload
                </Button>
              </SpaceBetween>
            }
          >
            Objects
          </Header>
        }
        filter={
          <SpaceBetween direction="horizontal" size="m" alignItems="center">
            <TextFilter
              filteringText={text}
              filteringPlaceholder="Find objects by prefix"
              filteringAriaLabel="Find objects by prefix"
              filteringClearAriaLabel="Clear filter"
              onChange={({ detail }) => setText(detail.filteringText)}
              onDelayedChange={({ detail }) => {
                setSearch(detail.filteringText);
                actions.setCurrentPage(1);
                actions.setSelectedItems([]);
              }}
            />
            <Toggle checked={versions} onChange={({ detail }) => onVersionsChange(detail.checked)}>
              Show versions
            </Toggle>
          </SpaceBetween>
        }
        pagination={
          <Pagination
            {...paginationProps}
            openEnd={objects.hasNextPage}
            disabled={objects.isFetchingNextPage}
            onNextPageClick={({ detail }) => {
              if (detail.requestedPageAvailable || !objects.hasNextPage) return;
              void objects
                .fetchNextPage()
                .then(
                  ({ isError }) => isError || actions.setCurrentPage(detail.requestedPageIndex),
                );
            }}
            ariaLabels={{
              paginationLabel: 'Object pages',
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
            preferences={{ pageSize }}
            pageSizePreference={{
              title: 'Page size',
              options: pageSizes.map((value) => ({ value, label: `${value} objects` })),
            }}
            onConfirm={({ detail }) => setPageSize(String(detail.pageSize ?? pageSize))}
          />
        }
      />
      {deleting && (
        <DeleteObjectsModal
          rows={deleting}
          onClose={(finished) => {
            setDeleting(undefined);
            if (finished) actions.setSelectedItems([]);
          }}
        />
      )}
    </SpaceBetween>
  );
}
