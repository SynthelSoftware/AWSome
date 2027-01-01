import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { kindRoutes } from '../kindRoutes.tsx';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Load balancing</h2>}>
    <p>
      A load balancer listens on ports. The rules of each listener send a request to a target group,
      which passes it to a healthy instance.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Requests really reach the instances. From this computer, use a listener on a port from 8080 to
      8089 and open http://localhost with that port.
    </p>
    <p>
      HTTPS listeners need a certificate service and are not offered. Neither are rules by source IP
      address, because the emulator applies them to every request.
    </p>
  </HelpPanel>
);
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Forms.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Forms.tsx')), help);

export const elb: ServiceDefinition = {
  id: 'elb',
  name: 'Elastic Load Balancing',
  description: 'Spread requests across instances',
  partOf: 'ec2',
  navigation: [
    { text: 'Load Balancers', href: '/elb/load-balancers' },
    { text: 'Target Groups', href: '/elb/target-groups' },
  ],
  routes: [
    { index: true, loader: () => redirect('/elb/load-balancers') },
    form('create-load-balancer', 'Create load balancer', (pages) => pages.CreateLoadBalancer),
    form('create-target-group', 'Create target group', (pages) => pages.CreateTargetGroup),
    kindRoutes(
      'load-balancers',
      'Load balancers',
      help,
      async () => (await import('./elb.tsx')).loadBalancers,
      [
        form('security-groups', 'Edit security groups', (pages) => pages.EditSecurityGroups),
        form('attributes', 'Edit attributes', (pages) => pages.EditLoadBalancerAttributes),
        form('tags', 'Edit tags', (pages) => pages.LoadBalancerTags),
        form('add-listener', 'Add listener', (pages) => pages.AddListener),
        form('listeners/:port', 'Listener', (pages) => pages.ListenerDetail),
        form('listeners/:port/edit', 'Edit listener', (pages) => pages.EditListener),
        form('listeners/:port/add-rule', 'Add rule', (pages) => pages.AddRule),
      ],
    ),
    kindRoutes(
      'target-groups',
      'Target groups',
      help,
      async () => (await import('./elb.tsx')).targetGroups,
      [
        form('register-targets', 'Register targets', (pages) => pages.RegisterTargets),
        form('health-check', 'Edit health check settings', (pages) => pages.EditHealthCheck),
        form('attributes', 'Edit attributes', (pages) => pages.EditTargetGroupAttributes),
        form('tags', 'Edit tags', (pages) => pages.TargetGroupTags),
      ],
    ),
  ],
};
