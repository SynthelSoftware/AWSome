import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { page, resource } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Virtual servers</h2>}>
    <p>
      An instance is a virtual server. It starts from an image (AMI), runs in a subnet, and keeps
      its data on volumes.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci runs every instance as a Docker container. The first launch of an image downloads it,
      which can take minutes. Instance types change only what is shown, not the speed.
    </p>
  </HelpPanel>
);

const list = (pick: (pages: typeof import('./Lists.tsx')) => ComponentType) => async () => ({
  Component: pick(await import('./Lists.tsx')),
});
const detail = (pick: (pages: typeof import('./Details.tsx')) => ComponentType) => async () => ({
  Component: pick(await import('./Details.tsx')),
});
const form = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Edit.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Edit.tsx')), help);

export const ec2: ServiceDefinition = {
  id: 'ec2',
  name: 'EC2',
  description: 'Virtual servers, volumes and images',
  navigation: [
    { text: 'Instances', href: '/ec2/instances', section: 'Instances' },
    { text: 'Launch Templates', href: '/autoscaling/launch-templates', section: 'Instances' },
    { text: 'AMIs', href: '/ec2/images', section: 'Images' },
    { text: 'Volumes', href: '/ec2/volumes', section: 'Elastic Block Store' },
    { text: 'Snapshots', href: '/ec2/snapshots', section: 'Elastic Block Store' },
    { text: 'Security Groups', href: '/vpc/security-groups', section: 'Network & Security' },
    { text: 'Elastic IPs', href: '/vpc/elastic-ips', section: 'Network & Security' },
    { text: 'Key Pairs', href: '/ec2/key-pairs', section: 'Network & Security' },
    { text: 'Load Balancers', href: '/elb/load-balancers', section: 'Load Balancing' },
    { text: 'Target Groups', href: '/elb/target-groups', section: 'Load Balancing' },
    { text: 'Auto Scaling Groups', href: '/autoscaling/groups', section: 'Auto Scaling' },
  ],
  routes: [
    { index: true, loader: () => redirect('/ec2/instances') },
    page(
      'launch-instance',
      'Launch an instance',
      async () => (await import('./Launch.tsx')).LaunchInstance,
      help,
    ),
    form('create-volume', 'Create volume', (pages) => pages.CreateVolume),
    form('import-key-pair', 'Import key pair', (pages) => pages.ImportKeyPair),
    resource(
      'instances',
      'Instances',
      help,
      'id',
      list((pages) => pages.InstanceList),
      detail((pages) => pages.InstanceDetail),
      [
        form('type', 'Change instance type', (pages) => pages.ChangeType),
        form('security-groups', 'Change security groups', (pages) => pages.ChangeGroups),
        form('create-image', 'Create image', (pages) => pages.CreateImage),
        form('tags', 'Edit tags', (pages) => pages.InstanceTags),
      ],
    ),
    resource(
      'images',
      'AMIs',
      help,
      'id',
      list((pages) => pages.ImageList),
      detail((pages) => pages.ImageDetail),
      [form('tags', 'Edit tags', (pages) => pages.ImageTags)],
    ),
    resource(
      'volumes',
      'Volumes',
      help,
      'id',
      list((pages) => pages.VolumeList),
      detail((pages) => pages.VolumeDetail),
      [
        form('modify', 'Modify volume', (pages) => pages.ModifyVolume),
        form('create-snapshot', 'Create snapshot', (pages) => pages.CreateSnapshot),
        form('attach', 'Attach volume', (pages) => pages.AttachVolume),
        form('tags', 'Edit tags', (pages) => pages.VolumeTags),
      ],
    ),
    resource(
      'snapshots',
      'Snapshots',
      help,
      'id',
      list((pages) => pages.SnapshotList),
      detail((pages) => pages.SnapshotDetail),
      [
        form('create-volume', 'Create volume', (pages) => pages.CreateVolume),
        form('tags', 'Edit tags', (pages) => pages.SnapshotTags),
      ],
    ),
    resource(
      'key-pairs',
      'Key pairs',
      help,
      'id',
      list((pages) => pages.KeyPairList),
      detail((pages) => pages.KeyPairDetail),
      [form('tags', 'Edit tags', (pages) => pages.KeyPairTags)],
    ),
  ],
};
