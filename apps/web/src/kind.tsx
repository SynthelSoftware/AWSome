import type { Tag } from '@awsome/shared';
import Alert from '@cloudscape-design/components/alert';
import type { TabsProps } from '@cloudscape-design/components/tabs';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router';
import { ActionsMenu, type Action } from './ActionsMenu.tsx';
import { CommandForm } from './CommandForm.tsx';
import type { Command, Runner, Step } from './commands.ts';
import { DeleteButton } from './DeleteButton.tsx';
import { Detail } from './Detail.tsx';
import { LinkButton } from './fields.tsx';
import { Load } from './Load.tsx';
import { PageLink } from './PageLink.tsx';
import { useRegion } from './preferences.ts';
import { ResourceTable, type Column } from './ResourceTable.tsx';
import { TagEditor } from './TagEditor.tsx';
import { useState } from 'react';

/** One kind of resource. Its list, details, menu and deletion all come from this. */
export interface Kind<Item> {
  /** The address of the list. A resource is below it, under its key. */
  path: string;
  title: string;
  description: string;
  singular: string;
  plural: string;
  useRunner: () => Runner;
  useList: () => UseQueryResult<Item[]>;
  /** Reads one resource, when the list does not say enough. Null when there is none. */
  useOne?: (key: string, kind: Kind<Item>) => UseQueryResult<Item | null>;
  /** Unique in the Region. Also its name unless `nameOf` says otherwise. */
  keyOf: (item: Item) => string;
  nameOf?: (item: Item) => string;
  /** After the name, which is always the first column. */
  columns: Column<Item>[];
  arn?: (item: Item) => string | undefined;
  summary: (item: Item) => { label: string; value: ReactNode }[];
  tabs: (item: Item) => TabsProps.Tab[];
  /** Pages for one resource, such as ['Edit', 'edit']. */
  pages?: [text: string, path: string][];
  /** More menu entries. `one` is set when exactly one resource is chosen. */
  actions?: (one: Item | undefined) => Action[];
  /** Buttons before the menu. */
  buttons?: (one: Item | undefined, items: Item[]) => ReactNode;
  /** The steps a deletion takes, which the dialog lists first. */
  remove?: (item: Item, region: string, signal: AbortSignal) => Step[] | Promise<Step[]>;
  whyNotDelete?: (item: Item) => string | undefined;
  /** The page for creating one. */
  create?: { text?: string; href: string };
}

export const pathOf = <Item,>(kind: Kind<Item>, item: Item) =>
  `${kind.path}/${encodeURIComponent(kind.keyOf(item))}`;
const nameOf = <Item,>(kind: Kind<Item>, item: Item) => (kind.nameOf ?? kind.keyOf)(item);

interface ActionsProps<Item> {
  kind: Kind<Item>;
  items: Item[];
  onDeleted?: () => void | Promise<void>;
}
function KindActions<Item>({ kind, items, onDeleted }: ActionsProps<Item>) {
  const runner = kind.useRunner();
  const one = items.length === 1 ? items[0] : undefined;
  const { remove } = kind;
  const actions: Action[] = [
    ...(kind.pages ?? []).map(([text, path]) => ({
      text,
      disabled: one === undefined,
      href: one === undefined ? '' : `${pathOf(kind, one)}/${path}`,
    })),
    ...(kind.actions?.(one) ?? []),
    ...(remove
      ? [
          {
            text: `Delete ${kind.singular}`,
            disabledReason: items.map((item) => kind.whyNotDelete?.(item)).find(Boolean),
            dialog: (onClose: () => void) => (
              <DeleteButton
                runner={runner}
                singular={kind.singular}
                plural={kind.plural}
                targets={items.map((item) => ({ name: nameOf(kind, item) }))}
                plan={async (signal) => {
                  const steps = items.map((item) => remove(item, runner.region, signal));
                  return (await Promise.all(steps)).flat();
                }}
                onClose={onClose}
                {...(onDeleted && { onDone: onDeleted })}
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      {kind.buttons?.(one, items)}
      {actions.length > 0 && <ActionsMenu disabled={!items.length} actions={actions} />}
    </>
  );
}

export function KindList<Item>({ kind, filters }: { kind: Kind<Item>; filters?: ReactNode }) {
  const { singular, create } = kind;
  return (
    <ResourceTable
      id={kind.path.slice(1).replace('/', '.')}
      fullPage
      title={kind.title}
      description={kind.description}
      singular={singular}
      plural={kind.plural}
      query={kind.useList()}
      keyOf={kind.keyOf}
      nameOf={(item) => nameOf(kind, item)}
      selection="multi"
      filters={filters}
      panel={(item) => <KindDetail kind={kind} id={kind.keyOf(item)} />}
      columns={[
        {
          id: 'name',
          header: 'Name',
          cell: (item) => <PageLink href={pathOf(kind, item)}>{nameOf(kind, item)}</PageLink>,
        },
        ...kind.columns,
      ]}
      actions={(items) => (
        <>
          <KindActions kind={kind} items={items} />
          {create && (
            <LinkButton primary href={create.href}>
              {create.text ?? `Create ${singular}`}
            </LinkButton>
          )}
        </>
      )}
    />
  );
}

/** Finds one in the list, which is already loaded after a click there. */
function useInList<Item>(key: string, kind: Kind<Item>): UseQueryResult<Item | null> {
  const list = kind.useList();
  const data = list.data && (list.data.find((item) => kind.keyOf(item) === key) ?? null);
  return { ...list, data } as UseQueryResult<Item | null>;
}
export function useOne<Item>(kind: Kind<Item>, key: string) {
  // A kind never changes, so neither does which of the two hooks runs.
  const use = kind.useOne ?? useInList<Item>;
  return use(key, kind);
}

/** The page of one resource, or the panel below the list when it gets a key. */
export function KindDetail<Item>({ kind, id: shown }: { kind: Kind<Item>; id?: string }) {
  const params = useParams();
  const key = shown ?? params.id!;
  const navigate = useNavigate();
  const [region] = useRegion();
  const { singular } = kind;
  return (
    <Load query={useOne(kind, key)} what={singular}>
      {(item) =>
        item === null ? (
          <Alert type="error" header={`${key} was not found`}>
            There is no {singular} with this name in {region}. It may be in another Region, which
            you can choose in the top navigation.
          </Alert>
        ) : (
          <Detail
            title={nameOf(kind, item)}
            embedded={shown !== undefined}
            arn={kind.arn?.(item)}
            summary={kind.summary(item)}
            tabs={kind.tabs(item)}
            actions={
              <KindActions kind={kind} items={[item]} onDeleted={() => navigate(kind.path)} />
            }
          />
        )
      }
    </Load>
  );
}

interface OneProps<Item> {
  kind: Kind<Item>;
  children: (item: Item, returnTo: string) => ReactNode;
}
/** Loads what the address names before an edit form starts. */
export function KindEdit<Item>({ kind, children }: OneProps<Item>) {
  const key = useParams().id!;
  return (
    <Load query={useOne(kind, key)} what={kind.singular} fresh>
      {(item) =>
        item === null
          ? `There is no ${kind.singular} with this name.`
          : children(item, pathOf(kind, item))
      }
    </Load>
  );
}

interface TagsFormProps {
  runner: Runner;
  name: string;
  tags: Tag[];
  limit?: number;
  returnTo: string;
  /** What saves the tags that are new or changed, and removes the others. */
  save: (changed: Tag[], removed: string[]) => Command[];
}
export function TagsForm({
  runner,
  name,
  tags: before,
  limit = 50,
  returnTo,
  save,
}: TagsFormProps) {
  const [tags, setTags] = useState(before);
  const changed = tags.filter(
    ({ Key, Value }) => !before.some((old) => old.Key === Key && old.Value === Value),
  );
  const removed = before.filter(({ Key }) => !tags.some((tag) => tag.Key === Key));
  const repeated = new Set(tags.map(({ Key }) => Key)).size < tags.length;
  return (
    <CommandForm
      runner={runner}
      title="Edit tags"
      description={`For ${name}`}
      commands={
        repeated
          ? 'Tag keys must be unique.'
          : changed.length || removed.length
            ? save(
                changed,
                removed.map(({ Key }) => Key),
              )
            : 'Nothing has changed.'
      }
      success="Successfully edited tags."
      returnTo={`${returnTo}?tab=tags`}
    >
      {(error) => (
        <>
          <TagEditor tags={tags} limit={limit} onChange={setTags} />
          {error && <Alert type="error">{error}</Alert>}
        </>
      )}
    </CommandForm>
  );
}
