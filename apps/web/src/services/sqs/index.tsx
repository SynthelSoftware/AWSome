import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Queues</h2>}>
    <p>
      One program sends messages to a queue and another one receives them. Whoever receives a
      message deletes it after the work is done. Otherwise it appears again.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const sqs: ServiceDefinition = {
  id: 'sqs',
  name: 'Simple Queue Service',
  description: 'Message queues',
  navigation: [{ text: 'Queues', href: '/sqs/queues' }],
  routes: [
    { index: true, loader: () => redirect('/sqs/queues') },
    form('create-queue', 'Create queue', (pages) => pages.CreateQueue),
    kindRoutes('queues', 'Queues', help, async () => (await import('./sqs.tsx')).queues, [
      form('edit', 'Edit', (pages) => pages.EditQueue),
      form('tags', 'Edit tags', (pages) => pages.QueueTags),
      page(
        'messages',
        'Send and receive messages',
        async () => (await import('./Messages.tsx')).Messages,
        help,
      ),
    ]),
  ],
};
