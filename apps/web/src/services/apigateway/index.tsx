import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>APIs</h2>}>
    <p>
      An HTTP API has routes that lead to integrations. A REST API has resources with methods, and
      must be deployed to a stage after every change.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci answers requests to the invoke URL of each stage. HTTP APIs use addresses below
      localhost.floci.io, a public name that leads to your own computer.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const apigateway: ServiceDefinition = {
  id: 'apigateway',
  name: 'API Gateway',
  description: 'Web addresses for functions and services',
  navigation: [{ text: 'APIs', href: '/apigateway/apis' }],
  routes: [
    { index: true, loader: () => redirect('/apigateway/apis') },
    form('create-api', 'Create API', (pages) => pages.CreateApi),
    kindRoutes('apis', 'APIs', help, async () => (await import('./apis.tsx')).apis, [
      form('edit', 'Edit', (pages) => pages.EditApi),
      form('tags', 'Edit tags', (pages) => pages.ApiTags),
      form('create-resource', 'Create resource', (pages) => pages.CreateResource),
      form('create-method', 'Create method', (pages) => pages.CreateMethod),
      form('deploy', 'Deploy API', (pages) => pages.DeployApi),
      form('create-route', 'Create route', (pages) => pages.CreateRoute),
      form('create-stage', 'Create stage', (pages) => pages.CreateStage),
      form('cors', 'Configure CORS', (pages) => pages.EditCors),
    ]),
  ],
};
