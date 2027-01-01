import { useCollection } from '@cloudscape-design/collection-hooks';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import CollectionPreferences from '@cloudscape-design/components/collection-preferences';
import Header from '@cloudscape-design/components/header';
import Pagination from '@cloudscape-design/components/pagination';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Table from '@cloudscape-design/components/table';
import TextFilter from '@cloudscape-design/components/text-filter';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { ButtonRow } from './ButtonRow.tsx';
import { ErrorAlert } from './ErrorAlert.tsx';
import { usePanel } from './panel.tsx';
import { usePreference } from './preferences.ts';

export interface Column<Item> {
  id: string;
  header: string;
  cell: (item: Item) => ReactNode;
  /** Also the field the column sorts by. Leave out when it cannot be sorted. */
  sortingField?: Extract<keyof Item, string>;
}

interface Props<Item> {
  /** Names the stored preferences, such as "s3.buckets". */
  id: string;
  title: string;
  description?: string;
  /** What one row is, and several are, in lower case. */
  singular: string;
  plural: string;
  query: UseQueryResult<Item[]>;
  /** The first column holds the name, which the filter searches. */
  columns: [Column<Item>, ...Column<Item>[]];
  keyOf: (item: Item) => string;
  nameOf: (item: Item) => string;
  selection?: 'single' | 'multi';
  /** Buttons for the chosen rows. */
  actions?: (selected: Item[]) => ReactNode;
  /** More filters, next to the text filter. */
  filters?: ReactNode;
  /** Details of the only selected row, shown below the page. */
  panel?: (item: Item) => ReactNode;
  /** Keeps the keys of the selected rows outside the table, such as between steps. */
  chosen?: string[];
  onChosen?: (keys: string[]) => void;
  /** Keeps the order of the data until the user sorts. */
  unsorted?: boolean;
  /** A table on a page of its own, rather than in a tab. */
  fullPage?: boolean;
}

const pageSizes = [10, 25, 50, 100];

/** The standard list: filter, sorting, pages, column preferences, selection and refresh. */
export function ResourceTable<Item>(props: Props<Item>) {
  const { id, title, singular, plural, query, columns, keyOf, nameOf, selection, fullPage } = props;
  const [storedSize, setPageSize] = usePreference(`${id}.pageSize`);
  const [storedHidden, setHidden] = usePreference(`${id}.hidden`);
  const [ownChosen, setOwnChosen] = useState<string[]>([]);
  const chosen = props.chosen ?? ownChosen;
  const pageSize = pageSizes.find((size) => String(size) === storedSize) ?? 25;
  const hidden = storedHidden?.split(',') ?? [];
  const contentDisplay = columns.map((column) => ({
    id: column.id,
    visible: !hidden.includes(column.id),
  }));
  const definitions = columns.map((column, index) => ({ ...column, isRowHeader: index === 0 }));

  const all = query.data ?? [];
  const { items, filteredItemsCount, collectionProps, filterProps, paginationProps, actions } =
    useCollection(all, {
      filtering: {
        filteringFunction: (item, text) => nameOf(item).toLowerCase().includes(text.toLowerCase()),
      },
      pagination: { pageSize },
      sorting: props.unsorted ? {} : { defaultState: { sortingColumn: definitions[0]! } },
    });
  // Kept as keys, so rows that were deleted or changed meanwhile are never acted on as they were.
  const selected = all.filter((item) => chosen.includes(keyOf(item)));

  const only = props.panel && selected.length === 1 ? selected[0] : undefined;
  usePanel(only && keyOf(only), () => ({ title: nameOf(only!), content: props.panel!(only!) }));
  const choose = (keys: string[]) => {
    if (!props.onChosen) return setOwnChosen(keys);
    // Rows that a filter hides stay chosen.
    const listed = new Set(all.map(keyOf));
    props.onChosen([...chosen.filter((key) => !listed.has(key)), ...keys]);
  };

  const none = (
    <Box textAlign="center" color="inherit">
      <b>No {plural}</b>
      <Box variant="p" color="inherit">
        You don't have any {plural}.
      </Box>
    </Box>
  );
  const noMatch = (
    <Box textAlign="center" color="inherit">
      <b>No matches</b>
      <Box variant="p" color="inherit">
        No {singular} name contains this text.
      </Box>
      <Button onClick={() => actions.setFiltering('')}>Clear filter</Button>
    </Box>
  );

  return (
    <SpaceBetween size="m">
      {query.isError && (
        <ErrorAlert
          header={`${plural[0]!.toUpperCase()}${plural.slice(1)} could not be loaded`}
          error={query.error}
          action={<Button onClick={() => void query.refetch()}>Retry</Button>}
        >
          {query.data && 'The list below may be out of date.'}
        </ErrorAlert>
      )}
      <Table<Item>
        {...collectionProps}
        variant={fullPage ? 'full-page' : 'container'}
        {...(selection && {
          selectionType: selection,
          selectedItems: selected,
          onSelectionChange: ({ detail }) => choose(detail.selectedItems.map(keyOf)),
        })}
        trackBy={keyOf}
        items={items}
        loading={query.isPending}
        loadingText={`Loading ${plural}`}
        empty={
          query.isError ? 'The list is not available.' : filterProps.filteringText ? noMatch : none
        }
        columnDefinitions={definitions}
        columnDisplay={contentDisplay}
        ariaLabels={{
          tableLabel: title,
          selectionGroupLabel: `${singular[0]!.toUpperCase()}${singular.slice(1)} selection`,
          allItemsSelectionLabel: () => `Select all ${plural} on this page`,
          itemSelectionLabel: (_, item) => `Select ${nameOf(item)}`,
        }}
        header={
          <Header
            variant={fullPage ? 'awsui-h1-sticky' : 'h2'}
            counter={
              query.data &&
              (selected.length ? `(${selected.length}/${all.length})` : `(${all.length})`)
            }
            description={props.description}
            actions={
              <ButtonRow>
                <Button
                  iconName="refresh"
                  ariaLabel={`Refresh ${plural}`}
                  loading={query.isFetching}
                  onClick={() => void query.refetch()}
                />
                {props.actions?.(selected)}
              </ButtonRow>
            }
          >
            {title}
          </Header>
        }
        filter={
          <SpaceBetween direction="horizontal" size="xs">
            <TextFilter
              {...filterProps}
              filteringPlaceholder={`Find ${plural}`}
              filteringAriaLabel={`Find ${plural} by name`}
              filteringClearAriaLabel="Clear filter"
              countText={`${filteredItemsCount} ${filteredItemsCount === 1 ? 'match' : 'matches'}`}
            />
            {props.filters}
          </SpaceBetween>
        }
        pagination={
          <Pagination
            {...paginationProps}
            ariaLabels={{
              paginationLabel: `${title} pages`,
              nextPageLabel: 'Next page',
              previousPageLabel: 'Previous page',
              pageLabel: (number) => `Page ${number}`,
            }}
          />
        }
        preferences={
          <CollectionPreferences
            title="Preferences"
            confirmLabel="Confirm"
            cancelLabel="Cancel"
            preferences={{ pageSize, contentDisplay }}
            pageSizePreference={{
              title: 'Page size',
              options: pageSizes.map((value) => ({ value, label: `${value} ${plural}` })),
            }}
            contentDisplayPreference={{
              title: 'Columns',
              options: columns.map((column, index) => ({
                id: column.id,
                label: column.header,
                alwaysVisible: index === 0,
              })),
            }}
            onConfirm={({ detail }) => {
              setPageSize(String(detail.pageSize ?? pageSize));
              setHidden(
                (detail.contentDisplay ?? [])
                  .filter(({ visible }) => !visible)
                  .map((column) => column.id)
                  .join(','),
              );
            }}
          />
        }
      />
    </SpaceBetween>
  );
}
