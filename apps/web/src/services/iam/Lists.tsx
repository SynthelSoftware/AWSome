import type { IamPolicy } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import Select from '@cloudscape-design/components/select';
import type { UseQueryResult } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { formatDate } from '../../format.ts';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable, type Column } from '../../ResourceTable.tsx';
import { DeleteButton } from './DeleteButton.tsx';
import {
  groupPath,
  isAwsManaged,
  policyPath,
  rolePath,
  useGroups,
  usePolicies,
  userPath,
  useRoles,
  useUsers,
} from './iam.ts';

function CreateButton({ what }: { what: string }) {
  const navigate = useNavigate();
  return (
    <Button variant="primary" onClick={() => void navigate(`/iam/create-${what}`)}>
      Create {what}
    </Button>
  );
}

export const path = { id: 'path', header: 'Path', sortingField: 'Path' as const };
export const created = {
  id: 'created',
  header: 'Creation time',
  sortingField: 'CreateDate' as const,
};

export const UserList = () => (
  <ResourceTable
    id="iam.users"
    fullPage
    title="Users"
    description="A user is a person or program with long-term credentials."
    singular="user"
    plural="users"
    query={useUsers()}
    keyOf={({ UserName }) => UserName}
    nameOf={({ UserName }) => UserName}
    selection="multi"
    columns={[
      {
        id: 'name',
        header: 'User name',
        cell: ({ UserName }) => <PageLink href={userPath(UserName)}>{UserName}</PageLink>,
        sortingField: 'UserName',
      },
      { ...path, cell: ({ Path }) => Path },
      { ...created, cell: ({ CreateDate }) => formatDate(CreateDate) },
    ]}
    actions={(selected) => (
      <>
        <DeleteButton
          singular="user"
          plural="users"
          targets={selected.map(({ UserName }) => ({ kind: 'User', name: UserName }))}
        />
        <CreateButton what="user" />
      </>
    )}
  />
);

export const GroupList = () => (
  <ResourceTable
    id="iam.groups"
    fullPage
    title="User groups"
    description="A group gives the same permissions to several users."
    singular="group"
    plural="groups"
    query={useGroups()}
    keyOf={({ GroupName }) => GroupName}
    nameOf={({ GroupName }) => GroupName}
    selection="multi"
    columns={[
      {
        id: 'name',
        header: 'Group name',
        cell: ({ GroupName }) => <PageLink href={groupPath(GroupName)}>{GroupName}</PageLink>,
        sortingField: 'GroupName',
      },
      { ...path, cell: ({ Path }) => Path },
      { ...created, cell: ({ CreateDate }) => formatDate(CreateDate) },
    ]}
    actions={(selected) => (
      <>
        <DeleteButton
          singular="group"
          plural="groups"
          targets={selected.map(({ GroupName }) => ({ kind: 'Group', name: GroupName }))}
        />
        <CreateButton what="group" />
      </>
    )}
  />
);

export const RoleList = () => (
  <ResourceTable
    id="iam.roles"
    fullPage
    title="Roles"
    description="A role gives temporary permissions to whoever its trust policy allows."
    singular="role"
    plural="roles"
    query={useRoles()}
    keyOf={({ RoleName }) => RoleName}
    nameOf={({ RoleName }) => RoleName}
    selection="multi"
    columns={[
      {
        id: 'name',
        header: 'Role name',
        cell: ({ RoleName }) => <PageLink href={rolePath(RoleName)}>{RoleName}</PageLink>,
        sortingField: 'RoleName',
      },
      {
        id: 'description',
        header: 'Description',
        cell: ({ Description }) => Description || '-',
        sortingField: 'Description',
      },
      { ...path, cell: ({ Path }) => Path },
      { ...created, cell: ({ CreateDate }) => formatDate(CreateDate) },
    ]}
    actions={(selected) => (
      <>
        <DeleteButton
          singular="role"
          plural="roles"
          targets={selected.map(({ RoleName }) => ({ kind: 'Role', name: RoleName }))}
        />
        <CreateButton what="role" />
      </>
    )}
  />
);

export const policyColumns: [Column<IamPolicy>, ...Column<IamPolicy>[]] = [
  {
    id: 'name',
    header: 'Policy name',
    cell: ({ PolicyName, Arn }) => <PageLink href={policyPath(Arn)}>{PolicyName}</PageLink>,
    sortingField: 'PolicyName',
  },
  {
    id: 'type',
    header: 'Type',
    cell: ({ Arn }) => (isAwsManaged(Arn) ? 'AWS managed' : 'Customer managed'),
  },
  {
    id: 'attached',
    header: 'Attached entities',
    cell: ({ AttachmentCount }) => AttachmentCount ?? '-',
    sortingField: 'AttachmentCount',
  },
];

const types = [
  { value: 'all', label: 'All types' },
  { value: 'customer', label: 'Customer managed' },
  { value: 'aws', label: 'AWS managed' },
];

/** All policies, with a choice of who manages them. */
export function usePolicyFilter() {
  const query = usePolicies();
  const [type, setType] = useState('all');
  const data =
    type === 'all'
      ? query.data
      : query.data?.filter(({ Arn }) => isAwsManaged(Arn) === (type === 'aws'));
  return {
    query: { ...query, data } as UseQueryResult<IamPolicy[]>,
    filters: (
      <Select
        ariaLabel="Filter by type"
        options={types}
        selectedOption={types.find(({ value }) => value === type)!}
        onChange={({ detail }) => setType(detail.selectedOption.value!)}
      />
    ),
  };
}

export function PolicyList() {
  const { query, filters } = usePolicyFilter();
  return (
    <ResourceTable
      id="iam.policies"
      fullPage
      title="Policies"
      description="A policy lists permissions. Attach it to users, groups and roles."
      singular="policy"
      plural="policies"
      query={query}
      filters={filters}
      keyOf={({ Arn }) => Arn}
      nameOf={({ PolicyName }) => PolicyName}
      selection="multi"
      columns={policyColumns}
      actions={(selected) => (
        <>
          <DeleteButton
            singular="policy"
            plural="policies"
            targets={selected.map(({ PolicyName, Arn }) => ({
              kind: 'Policy',
              name: PolicyName,
              arn: Arn,
            }))}
            disabledReason={
              selected.some(({ Arn }) => isAwsManaged(Arn))
                ? 'AWS managed policies cannot be deleted.'
                : undefined
            }
          />
          <CreateButton what="policy" />
        </>
      )}
    />
  );
}
