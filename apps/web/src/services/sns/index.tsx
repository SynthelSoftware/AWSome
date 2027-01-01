import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Topics and subscriptions</h2>}>
    <p>
      A message published to a topic goes to every subscription of it, such as a queue or a
      function.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci delivers to queues, functions and web addresses. It sends no real emails or text
      messages.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const sns: ServiceDefinition = {
  id: 'sns',
  name: 'Simple Notification Service',
  description: 'Publish messages to many subscribers',
  navigation: [
    { text: 'Topics', href: '/sns/topics' },
    { text: 'Subscriptions', href: '/sns/subscriptions' },
  ],
  routes: [
    { index: true, loader: () => redirect('/sns/topics') },
    form('create-topic', 'Create topic', (pages) => pages.CreateTopic),
    form('create-subscription', 'Create subscription', (pages) => pages.CreateSubscription),
    kindRoutes('topics', 'Topics', help, async () => (await import('./sns.tsx')).topics, [
      form('edit', 'Edit', (pages) => pages.EditTopic),
      form('publish', 'Publish message', (pages) => pages.Publish),
      form('tags', 'Edit tags', (pages) => pages.TopicTags),
    ]),
    kindRoutes(
      'subscriptions',
      'Subscriptions',
      help,
      async () => (await import('./sns.tsx')).subscriptions,
      [form('edit', 'Edit', (pages) => pages.EditSubscription)],
    ),
  ],
};
