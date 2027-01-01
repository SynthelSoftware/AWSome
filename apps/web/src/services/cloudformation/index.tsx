import HelpPanel from '@cloudscape-design/components/help-panel';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Stacks</h2>}>
    <p>
      CloudFormation creates, changes and deletes all resources of a template together, as one
      stack.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci creates the resource types it knows. For any other type it reports success but creates
      nothing. The Resources tab of a stack marks those.
    </p>
  </HelpPanel>
);

export const cloudformation: ServiceDefinition = {
  id: 'cloudformation',
  name: 'CloudFormation',
  description: 'Create resources from templates',
  navigation: [{ text: 'Stacks', href: '/cloudformation/stacks' }],
  routes: [
    { index: true, loader: () => redirect('/cloudformation/stacks') },
    page(
      'create-stack',
      'Create stack',
      async () => (await import('./StackWizard.tsx')).CreateStack,
      help,
    ),
    kindRoutes('stacks', 'Stacks', help, async () => (await import('./stacks.tsx')).stacks, [
      page(
        'update',
        'Update stack',
        async () => (await import('./StackWizard.tsx')).UpdateStack,
        help,
      ),
    ]),
  ],
};
