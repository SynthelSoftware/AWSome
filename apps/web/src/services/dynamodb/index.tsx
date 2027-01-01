import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Tables</h2>}>
    <p>
      A table holds items. Every item has the key of the table and any other attributes. A query
      reads the items of one partition key, a scan reads everything.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci stores tables itself. It keeps capacity and table class, but limits nothing because of
      them.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);
const items = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Items.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Items.tsx')), help);

export const dynamodb: ServiceDefinition = {
  id: 'dynamodb',
  name: 'DynamoDB',
  description: 'Managed NoSQL database',
  navigation: [{ text: 'Tables', href: '/dynamodb/tables' }],
  routes: [
    { index: true, loader: () => redirect('/dynamodb/tables') },
    form('create-table', 'Create table', (pages) => pages.CreateTable),
    kindRoutes('tables', 'Tables', help, async () => (await import('./dynamodb.tsx')).tables, [
      form('edit', 'Edit settings', (pages) => pages.EditTable),
      form('create-index', 'Create index', (pages) => pages.CreateIndex),
      form('time-to-live', 'Time to Live', (pages) => pages.EditTimeToLive),
      form('stream', 'Turn on stream', (pages) => pages.TurnOnStream),
      form('tags', 'Edit tags', (pages) => pages.TableTags),
      items('items', 'Explore table items', (pages) => pages.Items),
      items('create-item', 'Create item', (pages) => pages.CreateItem),
      items('item', 'Edit item', (pages) => pages.EditItem),
    ]),
  ],
};
