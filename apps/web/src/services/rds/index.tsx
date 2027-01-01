import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Databases</h2>}>
    <p>A DB instance is a database server that AWS runs, with storage and backups.</p>
    <h3>What the emulator does</h3>
    <p>
      Floci starts a real database in a Docker container. The first one of each engine downloads its
      image. Instance class, storage size and encryption are kept but change nothing.
    </p>
    <p>
      The endpoint is an address inside Docker, for other containers. Programs on your computer use
      localhost with the same port, which the compose file of AWSome opens for 7001 to 7099.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const rds: ServiceDefinition = {
  id: 'rds',
  name: 'RDS',
  description: 'Managed relational databases',
  navigation: [
    { text: 'Databases', href: '/rds/databases' },
    { text: 'Snapshots', href: '/rds/snapshots' },
  ],
  routes: [
    { index: true, loader: () => redirect('/rds/databases') },
    form('create-database', 'Create database', (pages) => pages.CreateDatabase),
    kindRoutes('databases', 'Databases', help, async () => (await import('./rds.tsx')).databases, [
      form('modify', 'Modify', (pages) => pages.ModifyDatabase),
      form('delete', 'Delete', (pages) => pages.DeleteDatabase),
      form('snapshot', 'Take snapshot', (pages) => pages.TakeSnapshot),
      form('tags', 'Edit tags', (pages) => pages.DatabaseTags),
    ]),
    kindRoutes('snapshots', 'Snapshots', help, async () => (await import('./rds.tsx')).snapshots, [
      form('restore', 'Restore snapshot', (pages) => pages.RestoreSnapshot),
    ]),
  ],
};
