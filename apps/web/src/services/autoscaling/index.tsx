import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Auto Scaling</h2>}>
    <p>
      An Auto Scaling group starts instances from a launch template until it has the desired number,
      and replaces those that fail.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Groups really start and terminate instances. Scaling policies are stored, but AWSome has not
      seen the emulator change the capacity because of one.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const autoscaling: ServiceDefinition = {
  id: 'autoscaling',
  name: 'Auto Scaling',
  description: 'Keep the right number of instances running',
  partOf: 'ec2',
  navigation: [
    { text: 'Auto Scaling Groups', href: '/autoscaling/groups' },
    { text: 'Launch Templates', href: '/autoscaling/launch-templates' },
  ],
  routes: [
    { index: true, loader: () => redirect('/autoscaling/groups') },
    form('create-group', 'Create Auto Scaling group', (pages) => pages.CreateGroup),
    form('create-launch-template', 'Create launch template', (pages) => pages.CreateLaunchTemplate),
    kindRoutes(
      'groups',
      'Auto Scaling groups',
      help,
      async () => (await import('./scaling.tsx')).groups,
      [
        form('edit', 'Edit', (pages) => pages.EditGroup),
        form('create-policy', 'Create scaling policy', (pages) => pages.CreatePolicy),
        form('tags', 'Edit tags', (pages) => pages.GroupTags),
      ],
    ),
    kindRoutes(
      'launch-templates',
      'Launch templates',
      help,
      async () => (await import('./scaling.tsx')).launchTemplates,
      [form('create-version', 'Create new version', (pages) => pages.CreateVersion)],
    ),
  ],
};
