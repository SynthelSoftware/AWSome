import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Functions</h2>}>
    <p>
      A function runs your code when something calls it: a test event, a queue, a stream or an API.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci runs each function in a Docker container with the runtime image that AWS publishes. The
      first run of a runtime downloads that image, which is several hundred megabytes.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const lambda: ServiceDefinition = {
  id: 'lambda',
  name: 'Lambda',
  description: 'Run code without managing servers',
  navigation: [{ text: 'Functions', href: '/lambda/functions' }],
  routes: [
    { index: true, loader: () => redirect('/lambda/functions') },
    form('create-function', 'Create function', (pages) => pages.CreateFunction),
    kindRoutes(
      'functions',
      'Functions',
      help,
      async () => (await import('./lambda.tsx')).functions,
      [
        form('edit', 'Edit general configuration', (pages) => pages.EditConfiguration),
        form('environment', 'Edit environment variables', (pages) => pages.EditEnvironment),
        form('add-trigger', 'Add trigger', (pages) => pages.AddTrigger),
        form('tags', 'Edit tags', (pages) => pages.FunctionTags),
      ],
    ),
  ],
};
