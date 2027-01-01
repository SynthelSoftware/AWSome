import type { Tag } from '@awsome/shared';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import Container from '@cloudscape-design/components/container';
import ContentLayout from '@cloudscape-design/components/content-layout';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import Header from '@cloudscape-design/components/header';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import SpaceBetween from '@cloudscape-design/components/space-between';
import Tabs, { type TabsProps } from '@cloudscape-design/components/tabs';
import type { ReactNode } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { ButtonRow } from '../../ButtonRow.tsx';
import { formatDate } from '../../format.ts';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { AccessKeys } from './AccessKeys.tsx';
import { ConfirmAction } from './ConfirmAction.tsx';
import { DeleteButton } from './DeleteButton.tsx';
import {
  command,
  entityOwners,
  groupPath,
  isAwsManaged,
  ownerPath,
  policyPath,
  prettyJson,
  rolePath,
  useIam,
  useIamList,
  userPath,
} from './iam.ts';
import { GroupUsers, UserGroups } from './Members.tsx';
import { Permissions } from './Permissions.tsx';

interface LayoutProps {
  title: string;
  arn: string;
  actions: ReactNode;
  summary: { label: string; value: ReactNode }[];
  tabs: TabsProps.Tab[];
}

/** What every IAM detail page has: actions, a summary with the ARN, and tabs kept in the address. */
function Detail({ title, arn, actions, summary, tabs }: LayoutProps) {
  const [params, setParams] = useSearchParams();
  const active = tabs.find(({ id }) => id === params.get('tab')) ?? tabs[0]!;
  return (
    <ContentLayout
      header={
        <Header variant="h1" actions={<ButtonRow>{actions}</ButtonRow>}>
          {title}
        </Header>
      }
    >
      <SpaceBetween size="l">
        <Container header={<Header variant="h2">Summary</Header>}>
          <KeyValuePairs
            columns={3}
            items={[
              {
                label: 'ARN',
                value: (
                  <CopyToClipboard
                    variant="inline"
                    textToCopy={arn}
                    textToDisplay={arn}
                    copyButtonAriaLabel="Copy ARN"
                    copySuccessText="ARN copied"
                    copyErrorText="The ARN could not be copied"
                  />
                ),
              },
              ...summary,
            ]}
          />
        </Container>
        <Tabs
          ariaLabel={`Details of ${title}`}
          tabs={tabs}
          activeTabId={active.id}
          onChange={({ detail }) => setParams({ tab: detail.activeTabId })}
        />
      </SpaceBetween>
    </ContentLayout>
  );
}

function EditButton({ href, children }: { href: string; children: ReactNode }) {
  const navigate = useNavigate();
  return <Button onClick={() => void navigate(href)}>{children}</Button>;
}

const tagsTab = (tags: Tag[] | undefined, path: string): TabsProps.Tab => ({
  id: 'tags',
  label: 'Tags',
  content: (
    <Container
      header={
        <Header
          variant="h2"
          counter={`(${tags?.length ?? 0})`}
          actions={<EditButton href={`${path}/tags`}>Edit tags</EditButton>}
        >
          Tags
        </Header>
      }
    >
      {tags?.length ? (
        <KeyValuePairs
          columns={3}
          items={tags.map(({ Key, Value }) => ({ label: Key, value: Value || '-' }))}
        />
      ) : (
        'No tags.'
      )}
    </Container>
  ),
});

const Document = ({ children }: { children: string }) => (
  <Box variant="code">
    <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{prettyJson(children)}</span>
  </Box>
);

export function UserDetail() {
  const name = useParams().user!;
  const navigate = useNavigate();
  return (
    <Load query={useIam('GetUser', { UserName: name })} what="user">
      {({ User }) => (
        <Detail
          title={name}
          arn={User.Arn}
          actions={
            <DeleteButton
              singular="user"
              plural="users"
              targets={[{ kind: 'User', name }]}
              onDone={() => navigate('/iam/users')}
            />
          }
          summary={[
            { label: 'User ID', value: User.UserId },
            { label: 'Created', value: formatDate(User.CreateDate) },
          ]}
          tabs={[
            {
              id: 'permissions',
              label: 'Permissions',
              content: <Permissions owner={{ kind: 'User', name }} />,
            },
            { id: 'groups', label: 'Groups', content: <UserGroups user={name} /> },
            {
              id: 'security',
              label: 'Security credentials',
              content: <AccessKeys user={name} />,
            },
            tagsTab(User.Tags, userPath(name)),
          ]}
        />
      )}
    </Load>
  );
}

export function GroupDetail() {
  const name = useParams().group!;
  const navigate = useNavigate();
  return (
    <Load query={useIam('GetGroup', { GroupName: name })} what="group">
      {({ Group }) => (
        <Detail
          title={name}
          arn={Group.Arn}
          actions={
            <>
              <EditButton href={`${groupPath(name)}/rename`}>Rename</EditButton>
              <DeleteButton
                singular="group"
                plural="groups"
                targets={[{ kind: 'Group', name }]}
                onDone={() => navigate('/iam/groups')}
              />
            </>
          }
          summary={[
            { label: 'Group ID', value: Group.GroupId },
            { label: 'Created', value: formatDate(Group.CreateDate) },
          ]}
          tabs={[
            { id: 'users', label: 'Users', content: <GroupUsers group={name} /> },
            {
              id: 'permissions',
              label: 'Permissions',
              content: <Permissions owner={{ kind: 'Group', name }} />,
            },
          ]}
        />
      )}
    </Load>
  );
}

export function RoleDetail() {
  const name = useParams().role!;
  const navigate = useNavigate();
  return (
    <Load query={useIam('GetRole', { RoleName: name })} what="role">
      {({ Role }) => (
        <Detail
          title={name}
          arn={Role.Arn}
          actions={
            <>
              <EditButton href={`${rolePath(name)}/edit`}>Edit</EditButton>
              <DeleteButton
                singular="role"
                plural="roles"
                targets={[{ kind: 'Role', name }]}
                onDone={() => navigate('/iam/roles')}
              />
            </>
          }
          summary={[
            { label: 'Description', value: Role.Description || '-' },
            {
              label: 'Maximum session duration',
              value: Role.MaxSessionDuration ? `${Role.MaxSessionDuration} seconds` : '-',
            },
            { label: 'Role ID', value: Role.RoleId },
            { label: 'Created', value: formatDate(Role.CreateDate) },
          ]}
          tabs={[
            {
              id: 'permissions',
              label: 'Permissions',
              content: <Permissions owner={{ kind: 'Role', name }} />,
            },
            {
              id: 'trust',
              label: 'Trust relationships',
              content: (
                <Container
                  header={
                    <Header
                      variant="h2"
                      description="Who can use this role, and when."
                      actions={
                        <EditButton href={`${rolePath(name)}/trust`}>Edit trust policy</EditButton>
                      }
                    >
                      Trust policy
                    </Header>
                  }
                >
                  <Document>{Role.AssumeRolePolicyDocument ?? ''}</Document>
                </Container>
              ),
            },
            tagsTab(Role.Tags, rolePath(name)),
          ]}
        />
      )}
    </Load>
  );
}

export function PolicyDetail() {
  const arn = useParams().policy!;
  const navigate = useNavigate();
  const fixed = isAwsManaged(arn);
  return (
    <Load query={useIam('GetPolicy', { PolicyArn: arn })} what="policy">
      {({ Policy }) => (
        <Detail
          title={Policy.PolicyName}
          arn={arn}
          actions={
            !fixed && (
              <DeleteButton
                singular="policy"
                plural="policies"
                targets={[{ kind: 'Policy', name: Policy.PolicyName, arn }]}
                onDone={() => navigate('/iam/policies')}
              />
            )
          }
          summary={[
            { label: 'Type', value: fixed ? 'AWS managed' : 'Customer managed' },
            { label: 'Description', value: Policy.Description || '-' },
            { label: 'Created', value: formatDate(Policy.CreateDate) },
            { label: 'Edited', value: formatDate(Policy.UpdateDate) },
          ]}
          tabs={[
            {
              id: 'permissions',
              label: 'Permissions',
              content: <PolicyPermissions arn={arn} version={Policy.DefaultVersionId} />,
            },
            { id: 'entities', label: 'Entities attached', content: <Entities arn={arn} /> },
            { id: 'versions', label: 'Policy versions', content: <Versions arn={arn} /> },
            ...(fixed ? [] : [tagsTab(Policy.Tags, policyPath(arn))]),
          ]}
        />
      )}
    </Load>
  );
}

function PolicyPermissions({ arn, version }: { arn: string; version: string }) {
  return (
    <Container
      header={
        <Header
          variant="h2"
          description={`Version ${version}, which is the default`}
          actions={
            !isAwsManaged(arn) && <EditButton href={`${policyPath(arn)}/edit`}>Edit</EditButton>
          }
        >
          Permissions defined in this policy
        </Header>
      }
    >
      <Load
        query={useIam('GetPolicyVersion', { PolicyArn: arn, VersionId: version })}
        what="policy document"
      >
        {({ PolicyVersion }) => <Document>{PolicyVersion.Document ?? ''}</Document>}
      </Load>
    </Container>
  );
}

const Entities = ({ arn }: { arn: string }) => (
  <ResourceTable
    id="iam.entities"
    title="Entities attached"
    description="Users, groups and roles with this policy."
    singular="entity"
    plural="entities"
    query={useIamList('ListEntitiesForPolicy', { PolicyArn: arn }, entityOwners)}
    keyOf={({ kind, name }) => `${kind} ${name}`}
    nameOf={({ name }) => name}
    columns={[
      {
        id: 'name',
        header: 'Entity name',
        cell: (owner) => <PageLink href={ownerPath(owner)}>{owner.name}</PageLink>,
        sortingField: 'name',
      },
      { id: 'kind', header: 'Entity type', cell: ({ kind }) => kind, sortingField: 'kind' },
    ]}
  />
);

function Versions({ arn }: { arn: string }) {
  const fixed = isAwsManaged(arn);
  return (
    <ResourceTable
      id="iam.versions"
      title="Policy versions"
      description="Only the default version is in effect. A policy can have five."
      singular="version"
      plural="versions"
      query={useIamList('ListPolicyVersions', { PolicyArn: arn }, ({ Versions: list }) => list)}
      keyOf={({ VersionId }) => VersionId}
      nameOf={({ VersionId }) => VersionId}
      {...(!fixed && { selection: 'single' as const })}
      columns={[
        {
          id: 'version',
          header: 'Version',
          cell: ({ VersionId, IsDefaultVersion }) =>
            `${VersionId}${IsDefaultVersion ? ' (default)' : ''}`,
        },
        {
          id: 'created',
          header: 'Creation time',
          cell: ({ CreateDate }) => formatDate(CreateDate),
          sortingField: 'CreateDate',
        },
      ]}
      actions={([version]) => {
        if (fixed) return null;
        const VersionId = version?.VersionId ?? '';
        const unusable = !version || version.IsDefaultVersion;
        const reason = version?.IsDefaultVersion ? 'This is the default version.' : undefined;
        return (
          <>
            <ConfirmAction
              button="Delete"
              disabled={unusable}
              disabledReason={reason}
              title={`Delete version ${VersionId}?`}
              commands={[command('DeletePolicyVersion', { PolicyArn: arn, VersionId })]}
              success={`Successfully deleted version ${VersionId}.`}
            >
              This cannot be undone.
            </ConfirmAction>
            <ConfirmAction
              button="Set as default"
              disabled={unusable}
              disabledReason={reason}
              title={`Set version ${VersionId} as default?`}
              commands={[command('SetDefaultPolicyVersion', { PolicyArn: arn, VersionId })]}
              success={`Version ${VersionId} is now the default.`}
            >
              It takes effect for everything this policy is attached to.
            </ConfirmAction>
          </>
        );
      }}
    />
  );
}
