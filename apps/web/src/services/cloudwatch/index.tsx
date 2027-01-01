import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Monitoring</h2>}>
    <p>
      Services write log events to log groups and report numbers as metrics. An alarm watches a
      metric.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci stores logs and metrics and checks alarms about once a minute. Most of its services
      report no metrics of their own, so the list may be empty until your code sends some.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Pages.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Pages.tsx')), help);

export const cloudwatch: ServiceDefinition = {
  id: 'cloudwatch',
  name: 'CloudWatch',
  description: 'Logs, metrics and alarms',
  navigation: [
    { text: 'All alarms', href: '/cloudwatch/alarms', section: 'Alarms' },
    { text: 'Log groups', href: '/cloudwatch/log-groups', section: 'Logs' },
    { text: 'All metrics', href: '/cloudwatch/metrics', section: 'Metrics' },
  ],
  routes: [
    { index: true, loader: () => redirect('/cloudwatch/alarms') },
    form('metrics', 'Metrics', (pages) => pages.Metrics),
    form('create-alarm', 'Create alarm', (pages) => pages.CreateAlarm),
    form('create-log-group', 'Create log group', (pages) => pages.CreateLogGroup),
    kindRoutes('alarms', 'Alarms', help, async () => (await import('./cloudwatch.tsx')).alarms, [
      form('edit', 'Edit', (pages) => pages.EditAlarm),
    ]),
    kindRoutes(
      'log-groups',
      'Log groups',
      help,
      async () => (await import('./cloudwatch.tsx')).logGroups,
      [
        form('retention', 'Edit retention setting', (pages) => pages.EditRetention),
        form('create-stream', 'Create log stream', (pages) => pages.CreateStream),
        form('events', 'Log events', (pages) => pages.LogEvents),
        form('streams/:stream', 'Log events', (pages) => pages.LogEvents),
        form('tags', 'Edit tags', (pages) => pages.LogGroupTags),
      ],
    ),
  ],
};
