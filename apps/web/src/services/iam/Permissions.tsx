import SpaceBetween from '@cloudscape-design/components/space-between';
import Button from '@cloudscape-design/components/button';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router';
import { Load } from '../../Load.tsx';
import { PageLink } from '../../PageLink.tsx';
import { ResourceTable } from '../../ResourceTable.tsx';
import { ConfirmAction } from './ConfirmAction.tsx';
import { NameField } from './Create.tsx';
import {
  attach,
  deleteInline,
  detach,
  isAwsManaged,
  ownerPath,
  policyPath,
  prettyJson,
  putInline,
  useAttached,
  useInline,
  useInlineDocument,
  type Owner,
} from './iam.ts';
import { IamForm } from './IamForm.tsx';
import { policyColumns, usePolicyFilter } from './Lists.tsx';
import { PolicyEditor } from './PolicyEditor.tsx';

/** Managed and inline policies of a user, group or role. */
export function Permissions({ owner }: { owner: Owner }) {
  const navigate = useNavigate();
  const attached = useAttached(owner);
  const editInline = (name: string) =>
    `${ownerPath(owner)}/inline-policy?${new URLSearchParams({ name })}`;

  return (
    <SpaceBetween size="l">
      <ResourceTable
        id="iam.attached"
        title="Attached policies"
        description="Managed policies, which can be shared."
        singular="attached policy"
        plural="attached policies"
        query={attached}
        keyOf={({ PolicyArn }) => PolicyArn}
        nameOf={({ PolicyName }) => PolicyName}
        selection="multi"
        columns={[
          {
            id: 'name',
            header: 'Policy name',
            cell: ({ PolicyName, PolicyArn }) => (
              <PageLink href={policyPath(PolicyArn)}>{PolicyName}</PageLink>
            ),
            sortingField: 'PolicyName',
          },
          {
            id: 'type',
            header: 'Type',
            cell: ({ PolicyArn }) => (isAwsManaged(PolicyArn) ? 'AWS managed' : 'Customer managed'),
          },
        ]}
        actions={(selected) => (
          <>
            <ConfirmAction
              button="Detach"
              disabled={!selected.length}
              title="Detach policies?"
              commands={selected.map(({ PolicyArn }) => detach(owner, PolicyArn))}
              success="Successfully detached policies."
            >
              {owner.name} loses the permissions in{' '}
              <b>{selected.map(({ PolicyName }) => PolicyName).join(', ')}</b>. The policies
              themselves stay.
            </ConfirmAction>
            <Button onClick={() => void navigate(`${ownerPath(owner)}/attach-policies`)}>
              Attach policies
            </Button>
          </>
        )}
      />
      <ResourceTable
        id="iam.inline"
        title="Inline policies"
        description={`Policies that belong only to this ${owner.kind.toLowerCase()}.`}
        singular="inline policy"
        plural="inline policies"
        query={useInline(owner)}
        keyOf={({ name }) => name}
        nameOf={({ name }) => name}
        selection="multi"
        columns={[
          {
            id: 'name',
            header: 'Policy name',
            cell: ({ name }) => <PageLink href={editInline(name)}>{name}</PageLink>,
            sortingField: 'name',
          },
        ]}
        actions={(selected) => (
          <>
            <ConfirmAction
              button="Delete"
              disabled={!selected.length}
              title="Delete inline policies?"
              commands={selected.map(({ name }) => deleteInline(owner, name))}
              success="Successfully deleted inline policies."
            >
              This deletes <b>{selected.map(({ name }) => name).join(', ')}</b> from {owner.name}.
              It cannot be undone.
            </ConfirmAction>
            <Button onClick={() => void navigate(`${ownerPath(owner)}/inline-policy`)}>
              Create inline policy
            </Button>
          </>
        )}
      />
    </SpaceBetween>
  );
}

/** The user, group or role in the page address. */
function useOwner(): Owner {
  const { user, group, role } = useParams();
  if (user) return { kind: 'User', name: user };
  if (group) return { kind: 'Group', name: group };
  return { kind: 'Role', name: role! };
}

export function AttachPolicies() {
  const owner = useOwner();
  const navigate = useNavigate();
  const attached = useAttached(owner);
  const { query, filters } = usePolicyFilter();
  return (
    <Load query={attached} what="attached policies">
      {(current) => {
        const has = new Set(current.map(({ PolicyArn }) => PolicyArn));
        return (
          <ResourceTable
            id="iam.attach"
            fullPage
            title={`Attach policies to ${owner.name}`}
            singular="policy"
            plural="policies"
            query={
              { ...query, data: query.data?.filter(({ Arn }) => !has.has(Arn)) } as typeof query
            }
            filters={filters}
            keyOf={({ Arn }) => Arn}
            nameOf={({ PolicyName }) => PolicyName}
            selection="multi"
            columns={policyColumns}
            actions={(selected) => (
              <ConfirmAction
                primary
                button="Attach policies"
                disabled={!selected.length}
                title="Attach policies?"
                commands={selected.map(({ Arn }) => attach(owner, Arn))}
                success="Successfully attached policies."
                onDone={() => navigate(ownerPath(owner))}
              >
                {owner.name} gets the permissions in{' '}
                <b>{selected.map(({ PolicyName }) => PolicyName).join(', ')}</b>.
              </ConfirmAction>
            )}
          />
        );
      }}
    </Load>
  );
}

const emptyPolicy = prettyJson(
  '{"Version":"2012-10-17","Statement":[{"Sid":"Statement1","Effect":"Allow","Action":[],"Resource":[]}]}',
);

/** Edits the inline policy named in the address, or creates one when there is none. */
export function InlinePolicy() {
  const owner = useOwner();
  const name = useSearchParams()[0].get('name');
  return name === null ? (
    <InlineForm owner={owner} document={emptyPolicy} />
  ) : (
    <EditInline owner={owner} name={name} />
  );
}

function EditInline({ owner, name }: { owner: Owner; name: string }) {
  return (
    <Load query={useInlineDocument(owner, name)} what="inline policy" fresh>
      {({ PolicyDocument }) => (
        <InlineForm owner={owner} current={name} document={prettyJson(PolicyDocument)} />
      )}
    </Load>
  );
}

interface InlineProps {
  owner: Owner;
  current?: string;
  document: string;
}
function InlineForm({ owner, current, document }: InlineProps) {
  const [name, setName] = useState(current ?? '');
  const [text, setText] = useState(document);
  const existing = useInline(owner);
  // Saving under a name that exists would silently replace that policy.
  const taken = current === undefined && existing.data?.some((other) => other.name === name);
  return (
    <IamForm
      title={current === undefined ? 'Create inline policy' : `Edit ${current}`}
      description={`For ${owner.kind.toLowerCase()} ${owner.name}`}
      submitText={current === undefined ? 'Create policy' : 'Save changes'}
      commands={
        taken
          ? 'An inline policy with this policy name already exists.'
          : [putInline(owner, name, text)]
      }
      success={`Successfully saved inline policy "${name}".`}
      returnTo={ownerPath(owner)}
    >
      {(error) => {
        const aboutName = error?.includes('policy name') ? error : undefined;
        return (
          <SpaceBetween size="l">
            {current === undefined && (
              <NameField
                label="Policy name"
                max={128}
                value={name}
                error={aboutName}
                onChange={setName}
              />
            )}
            <PolicyEditor
              kind="identity"
              label="Policy"
              value={text}
              error={aboutName ? undefined : error}
              onChange={setText}
            />
          </SpaceBetween>
        );
      }}
    </IamForm>
  );
}
