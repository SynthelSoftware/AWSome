import type { IamGroup, IamUser } from '@awsome/shared';
import Button from '@cloudscape-design/components/button';
import { useNavigate, useParams } from 'react-router';
import { formatDate } from '../../format.ts';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable, type Column } from '../../ResourceTable.tsx';
import { ConfirmAction } from './ConfirmAction.tsx';
import {
  command,
  groupPath,
  useGroups,
  useMembers,
  userPath,
  useUserGroups,
  useUsers,
} from './iam.ts';

const userColumns: [Column<IamUser>, ...Column<IamUser>[]] = [
  {
    id: 'name',
    header: 'User name',
    cell: ({ UserName }) => <PageLink href={userPath(UserName)}>{UserName}</PageLink>,
    sortingField: 'UserName',
  },
  {
    id: 'created',
    header: 'Creation time',
    cell: ({ CreateDate }) => formatDate(CreateDate),
    sortingField: 'CreateDate',
  },
];
const groupColumns: [Column<IamGroup>, ...Column<IamGroup>[]] = [
  {
    id: 'name',
    header: 'Group name',
    cell: ({ GroupName }) => <PageLink href={groupPath(GroupName)}>{GroupName}</PageLink>,
    sortingField: 'GroupName',
  },
  {
    id: 'created',
    header: 'Creation time',
    cell: ({ CreateDate }) => formatDate(CreateDate),
    sortingField: 'CreateDate',
  },
];

const userNames = (users: IamUser[]) => users.map(({ UserName }) => UserName).join(', ');
const groupNames = (groups: IamGroup[]) => groups.map(({ GroupName }) => GroupName).join(', ');

export function GroupUsers({ group }: { group: string }) {
  const navigate = useNavigate();
  return (
    <ResourceTable
      id="iam.group.users"
      title="Users in this group"
      singular="user"
      plural="users"
      query={useMembers(group)}
      keyOf={({ UserName }) => UserName}
      nameOf={({ UserName }) => UserName}
      selection="multi"
      columns={userColumns}
      actions={(selected) => (
        <>
          <ConfirmAction
            button="Remove"
            disabled={!selected.length}
            title="Remove users from the group?"
            commands={selected.map(({ UserName }) =>
              command('RemoveUserFromGroup', { GroupName: group, UserName }),
            )}
            success="Successfully removed users from the group."
          >
            <b>{userNames(selected)}</b> will lose the permissions of {group}. The users themselves
            stay.
          </ConfirmAction>
          <Button onClick={() => void navigate(`${groupPath(group)}/add-users`)}>Add users</Button>
        </>
      )}
    />
  );
}

export function AddUsers() {
  const group = useParams().group!;
  const navigate = useNavigate();
  const users = useUsers();
  return (
    <Load query={useMembers(group)} what="members">
      {(members) => {
        const has = new Set(members.map(({ UserName }) => UserName));
        const others = users.data?.filter(({ UserName }) => !has.has(UserName));
        return (
          <ResourceTable
            id="iam.add-users"
            fullPage
            title={`Add users to ${group}`}
            singular="user"
            plural="users"
            query={{ ...users, data: others } as typeof users}
            keyOf={({ UserName }) => UserName}
            nameOf={({ UserName }) => UserName}
            selection="multi"
            columns={userColumns}
            actions={(selected) => (
              <ConfirmAction
                primary
                button="Add users"
                disabled={!selected.length}
                title="Add users to the group?"
                commands={selected.map(({ UserName }) =>
                  command('AddUserToGroup', { GroupName: group, UserName }),
                )}
                success="Successfully added users to the group."
                onDone={() => navigate(groupPath(group))}
              >
                <b>{userNames(selected)}</b> will get the permissions of {group}.
              </ConfirmAction>
            )}
          />
        );
      }}
    </Load>
  );
}

export function UserGroups({ user }: { user: string }) {
  const navigate = useNavigate();
  return (
    <ResourceTable
      id="iam.user.groups"
      title="Groups of this user"
      singular="group"
      plural="groups"
      query={useUserGroups(user)}
      keyOf={({ GroupName }) => GroupName}
      nameOf={({ GroupName }) => GroupName}
      selection="multi"
      columns={groupColumns}
      actions={(selected) => (
        <>
          <ConfirmAction
            button="Remove"
            disabled={!selected.length}
            title="Remove the user from groups?"
            commands={selected.map(({ GroupName }) =>
              command('RemoveUserFromGroup', { GroupName, UserName: user }),
            )}
            success="Successfully removed the user from groups."
          >
            {user} will lose the permissions of <b>{groupNames(selected)}</b>.
          </ConfirmAction>
          <Button onClick={() => void navigate(`${userPath(user)}/add-to-groups`)}>
            Add to groups
          </Button>
        </>
      )}
    />
  );
}

export function AddToGroups() {
  const user = useParams().user!;
  const navigate = useNavigate();
  const groups = useGroups();
  return (
    <Load query={useUserGroups(user)} what="groups of the user">
      {(current) => {
        const has = new Set(current.map(({ GroupName }) => GroupName));
        const others = groups.data?.filter(({ GroupName }) => !has.has(GroupName));
        return (
          <ResourceTable
            id="iam.add-to-groups"
            fullPage
            title={`Add ${user} to groups`}
            singular="group"
            plural="groups"
            query={{ ...groups, data: others } as typeof groups}
            keyOf={({ GroupName }) => GroupName}
            nameOf={({ GroupName }) => GroupName}
            selection="multi"
            columns={groupColumns}
            actions={(selected) => (
              <ConfirmAction
                primary
                button="Add to groups"
                disabled={!selected.length}
                title="Add the user to groups?"
                commands={selected.map(({ GroupName }) =>
                  command('AddUserToGroup', { GroupName, UserName: user }),
                )}
                success="Successfully added the user to groups."
                onDone={() => navigate(`${userPath(user)}?tab=groups`)}
              >
                {user} will get the permissions of <b>{groupNames(selected)}</b>.
              </ConfirmAction>
            )}
          />
        );
      }}
    </Load>
  );
}
