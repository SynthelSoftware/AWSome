import HelpPanel from '@cloudscape-design/components/help-panel';
import { redirect, type RouteObject } from 'react-router';
import type { PageHandle, ServiceDefinition } from '../index.ts';
import { page } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Identity and Access Management</h2>}>
    <p>
      IAM decides who can do what. Permissions are written in policies and given to users, groups
      and roles. IAM is the same in every Region.
    </p>
    <h3>Are permissions enforced here?</h3>
    <p>
      Floci stores policies but allows every request by default. Its{' '}
      <code>FLOCI_SERVICES_IAM_ENFORCEMENT_ENABLED</code> setting for IAM turns the checks on.
    </p>
  </HelpPanel>
);
const policyHelp = (
  <HelpPanel header={<h2>Writing a policy</h2>}>
    <p>
      Each statement allows or denies actions, such as <code>s3:GetObject</code>, on resources given
      as ARNs. An asterisk stands for any text.
    </p>
    <p>Nothing is allowed unless a statement allows it. Deny always wins over Allow.</p>
  </HelpPanel>
);

const inlinePolicy = page(
  'inline-policy',
  'Inline policy',
  async () => (await import('./Permissions.tsx')).InlinePolicy,
  policyHelp,
);
const attachPolicies = page(
  'attach-policies',
  'Attach policies',
  async () => (await import('./Permissions.tsx')).AttachPolicies,
);
const tags = page('tags', 'Edit tags', async () => (await import('./Edit.tsx')).EditTags);

/** A list page with the detail page of one resource, and that resource's own pages, below it. */
function resource(
  path: string,
  title: string,
  param: string,
  list: RouteObject['lazy'],
  detail: RouteObject['lazy'],
  pages: RouteObject[],
): RouteObject {
  return {
    path,
    handle: { title, help } satisfies PageHandle,
    children: [
      { index: true, lazy: list! },
      {
        path: `:${param}`,
        // The name of a policy is the last part of its ARN.
        handle: {
          title: (params) => params[param]?.split('/').at(-1) ?? '',
        } satisfies PageHandle,
        children: [{ index: true, lazy: detail! }, ...pages],
      },
    ],
  };
}

export const iam: ServiceDefinition = {
  id: 'iam',
  name: 'IAM',
  description: 'Users, roles and permissions',
  global: true,
  navigation: [
    { text: 'Users', href: '/iam/users' },
    { text: 'User groups', href: '/iam/groups' },
    { text: 'Roles', href: '/iam/roles' },
    { text: 'Policies', href: '/iam/policies' },
  ],
  routes: [
    { index: true, loader: () => redirect('/iam/users') },
    page('create-user', 'Create user', async () => (await import('./Create.tsx')).CreateUser, help),
    page(
      'create-group',
      'Create user group',
      async () => (await import('./Create.tsx')).CreateGroup,
      help,
    ),
    page(
      'create-role',
      'Create role',
      async () => (await import('./Create.tsx')).CreateRole,
      policyHelp,
    ),
    page(
      'create-policy',
      'Create policy',
      async () => (await import('./Create.tsx')).CreatePolicy,
      policyHelp,
    ),
    resource(
      'users',
      'Users',
      'user',
      async () => ({ Component: (await import('./Lists.tsx')).UserList }),
      async () => ({ Component: (await import('./Details.tsx')).UserDetail }),
      [
        attachPolicies,
        inlinePolicy,
        tags,
        page(
          'add-to-groups',
          'Add to groups',
          async () => (await import('./Members.tsx')).AddToGroups,
        ),
      ],
    ),
    resource(
      'groups',
      'User groups',
      'group',
      async () => ({ Component: (await import('./Lists.tsx')).GroupList }),
      async () => ({ Component: (await import('./Details.tsx')).GroupDetail }),
      [
        attachPolicies,
        inlinePolicy,
        page('rename', 'Rename', async () => (await import('./Edit.tsx')).RenameGroup),
        page('add-users', 'Add users', async () => (await import('./Members.tsx')).AddUsers),
      ],
    ),
    resource(
      'roles',
      'Roles',
      'role',
      async () => ({ Component: (await import('./Lists.tsx')).RoleList }),
      async () => ({ Component: (await import('./Details.tsx')).RoleDetail }),
      [
        attachPolicies,
        inlinePolicy,
        tags,
        page('edit', 'Edit role', async () => (await import('./Edit.tsx')).EditRole),
        page(
          'trust',
          'Edit trust policy',
          async () => (await import('./Edit.tsx')).EditTrust,
          policyHelp,
        ),
      ],
    ),
    resource(
      'policies',
      'Policies',
      'policy',
      async () => ({ Component: (await import('./Lists.tsx')).PolicyList }),
      async () => ({ Component: (await import('./Details.tsx')).PolicyDetail }),
      [
        tags,
        page(
          'edit',
          'Edit policy',
          async () => (await import('./Edit.tsx')).EditPolicy,
          policyHelp,
        ),
      ],
    ),
  ],
};
