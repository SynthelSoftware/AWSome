import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType, ReactNode } from 'react';
import { redirect, type RouteObject } from 'react-router';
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

const bucketHelp = (
  <HelpPanel header={<h2>Bucket details</h2>}>
    <p>
      Objects are listed by name. Folders are only shared beginnings of object names, such as{' '}
      <code>logs/</code>.
    </p>
    <p>
      <b>Properties</b> covers versioning, tags and encryption. <b>Permissions</b> covers public
      access, the bucket policy and CORS. <b>Management</b> covers lifecycle rules.
    </p>
  </HelpPanel>
);

/** One page below a bucket. */
function page(
  path: string,
  title: string,
  load: () => Promise<ComponentType>,
  help?: ReactNode,
): RouteObject {
  const handle: PageHandle = { title, ...(help && { help }) };
  return { path, handle, lazy: async () => ({ Component: await load() }) };
}

export const s3: ServiceDefinition = {
  id: 's3',
  name: 'S3',
  description: 'Object storage in buckets',
  navigation: [{ text: 'General purpose buckets', href: '/s3/buckets' }],
  routes: [
    { index: true, loader: () => redirect('/s3/buckets') },
    {
      path: 'create-bucket',
      handle: { title: 'Create bucket', help: createHelp } satisfies PageHandle,
      lazy: async () => ({ Component: (await import('./CreateBucket.tsx')).CreateBucket }),
    },
    {
      path: 'buckets',
      handle: { title: 'Buckets', help: bucketsHelp } satisfies PageHandle,
      children: [
        {
          index: true,
          lazy: async () => ({ Component: (await import('./BucketList.tsx')).BucketList }),
        },
        {
          path: ':bucket',
          handle: {
            title: ({ bucket }) => bucket ?? '',
            help: bucketHelp,
          } satisfies PageHandle,
          lazy: async () => ({ Component: (await import('./BucketLayout.tsx')).BucketLayout }),
          children: [
            {
              index: true,
              lazy: async () => ({ Component: (await import('./BucketDetail.tsx')).BucketDetail }),
            },
            page(
              'delete',
              'Delete bucket',
              async () => (await import('./DeleteBucket.tsx')).DeleteBucket,
              deleteHelp,
            ),
            page(
              'empty',
              'Empty bucket',
              async () => (await import('./EmptyBucket.tsx')).EmptyBucket,
            ),
            page('upload', 'Upload', async () => (await import('./Upload.tsx')).Upload),
            page(
              'create-folder',
              'Create folder',
              async () => (await import('./CreateFolder.tsx')).CreateFolder,
            ),
            page(
              'object',
              'Object details',
              async () => (await import('./ObjectDetail.tsx')).ObjectDetail,
            ),
            page(
              'object-tags',
              'Edit object tags',
              async () => (await import('./ObjectTags.tsx')).ObjectTags,
            ),
            page(
              'versioning',
              'Edit Bucket Versioning',
              async () => (await import('./settings/Versioning.tsx')).EditVersioning,
            ),
            page(
              'tags',
              'Edit bucket tags',
              async () => (await import('./settings/Tags.tsx')).EditTags,
            ),
            page(
              'encryption',
              'Edit default encryption',
              async () => (await import('./settings/Encryption.tsx')).EditEncryption,
            ),
            page(
              'public-access',
              'Edit Block public access',
              async () => (await import('./settings/PublicAccess.tsx')).EditPublicAccess,
            ),
            page(
              'policy',
              'Edit bucket policy',
              async () => (await import('./settings/JsonSettings.tsx')).EditPolicy,
            ),
            page(
              'cors',
              'Edit CORS',
              async () => (await import('./settings/JsonSettings.tsx')).EditCors,
            ),
            page(
              'lifecycle',
              'Edit lifecycle rules',
              async () => (await import('./settings/JsonSettings.tsx')).EditLifecycle,
            ),
            page(
              'create-lifecycle-rule',
              'Create lifecycle rule',
              async () => (await import('./settings/CreateLifecycleRule.tsx')).CreateLifecycleRule,
            ),
          ],
        },
      ],
    },
  ],
};
