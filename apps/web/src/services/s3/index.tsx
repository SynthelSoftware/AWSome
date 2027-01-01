import HelpPanel from '@cloudscape-design/components/help-panel';
import { redirect } from 'react-router';
import type { PageHandle, ServiceDefinition } from '../index.ts';

const bucketsHelp = (
  <HelpPanel header={<h2>Buckets</h2>}>
    <p>
      A bucket holds objects, which are files and their metadata. The list shows buckets from every
      Region. Each bucket lives in the one Region where it was created.
    </p>
  </HelpPanel>
);
const createHelp = (
  <HelpPanel header={<h2>Create a bucket</h2>}>
    <p>
      The bucket is created in the Region shown in the top navigation. You cannot change its name or
      Region later.
    </p>
    <p>
      The emulator accepts some names that AWS refuses. AWSome applies the AWS rules, so a name that
      works here is also valid there.
    </p>
  </HelpPanel>
);
const deleteHelp = (
  <HelpPanel header={<h2>Delete a bucket</h2>}>
    <p>Only an empty bucket can be deleted. This cannot be undone.</p>
  </HelpPanel>
);

export const s3: ServiceDefinition = {
  id: 's3',
  name: 'S3',
  description: 'Object storage in buckets',
  navigation: [{ text: 'General purpose buckets', href: '/s3/buckets' }],
  routes: [
    { index: true, loader: () => redirect('/s3/buckets') },
    {
      path: 'buckets',
      handle: { title: 'Buckets', help: bucketsHelp } satisfies PageHandle,
      children: [
        {
          index: true,
          lazy: async () => ({ Component: (await import('./BucketList.tsx')).BucketList }),
        },
        {
          path: 'create',
          handle: { title: 'Create bucket', help: createHelp } satisfies PageHandle,
          lazy: async () => ({ Component: (await import('./CreateBucket.tsx')).CreateBucket }),
        },
        {
          path: ':bucket/delete',
          handle: { title: 'Delete bucket', help: deleteHelp } satisfies PageHandle,
          lazy: async () => ({ Component: (await import('./DeleteBucket.tsx')).DeleteBucket }),
        },
      ],
    },
  ],
};
