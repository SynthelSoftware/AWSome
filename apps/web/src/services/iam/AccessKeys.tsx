import Alert from '@cloudscape-design/components/alert';
import Box from '@cloudscape-design/components/box';
import Button from '@cloudscape-design/components/button';
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard';
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs';
import Modal from '@cloudscape-design/components/modal';
import SpaceBetween from '@cloudscape-design/components/space-between';
import StatusIndicator from '@cloudscape-design/components/status-indicator';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { CliCommand } from '../../CliCommand.tsx';
import { ErrorAlert } from '../../ErrorAlert.tsx';
import { formatDate } from '../../format.ts';
import { ResourceTable } from '../../ResourceTable.tsx';
import { ConfirmAction } from './ConfirmAction.tsx';
import { callIam, command, iamKey, iamRegion, useIam, useIamList } from './iam.ts';

function LastUsed({ id }: { id: string }) {
  const { data, isError } = useIam('GetAccessKeyLastUsed', { AccessKeyId: id });
  if (isError) return <StatusIndicator type="warning">Not available</StatusIndicator>;
  if (!data) return <StatusIndicator type="loading">Loading</StatusIndicator>;
  const { LastUsedDate, ServiceName } = data.AccessKeyLastUsed ?? {};
  return LastUsedDate ? `${formatDate(LastUsedDate)}, ${ServiceName}` : 'Never';
}

export function AccessKeys({ user }: { user: string }) {
  const keys = useIamList(
    'ListAccessKeys',
    { UserName: user },
    ({ AccessKeyMetadata }) => AccessKeyMetadata,
  );
  return (
    <ResourceTable
      id="iam.keys"
      title="Access keys"
      description="Let programs sign requests as this user. A user can have two."
      singular="access key"
      plural="access keys"
      query={keys}
      keyOf={({ AccessKeyId }) => AccessKeyId}
      nameOf={({ AccessKeyId }) => AccessKeyId}
      selection="single"
      columns={[
        {
          id: 'id',
          header: 'Access key ID',
          cell: ({ AccessKeyId }) => AccessKeyId,
          sortingField: 'AccessKeyId',
        },
        {
          id: 'status',
          header: 'Status',
          cell: ({ Status }) => (
            <StatusIndicator type={Status === 'Active' ? 'success' : 'stopped'}>
              {Status}
            </StatusIndicator>
          ),
          sortingField: 'Status',
        },
        {
          id: 'used',
          header: 'Last used',
          cell: ({ AccessKeyId }) => <LastUsed id={AccessKeyId} />,
        },
        {
          id: 'created',
          header: 'Creation time',
          cell: ({ CreateDate }) => formatDate(CreateDate),
          sortingField: 'CreateDate',
        },
      ]}
      actions={([key]) => {
        const AccessKeyId = key?.AccessKeyId ?? '';
        const active = key?.Status === 'Active';
        const change = active || !key ? 'Deactivate' : 'Activate';
        return (
          <>
            <ConfirmAction
              button={change}
              disabled={!key}
              title={`${change} access key?`}
              commands={[
                command('UpdateAccessKey', {
                  UserName: user,
                  AccessKeyId,
                  Status: active ? 'Inactive' : 'Active',
                }),
              ]}
              success={`Successfully ${change.toLowerCase()}d access key ${AccessKeyId}.`}
            >
              Requests signed with <b>{AccessKeyId}</b>{' '}
              {active ? 'will stop working until you activate it again' : 'will work again'}.
            </ConfirmAction>
            <ConfirmAction
              button="Delete"
              disabled={!key || active}
              disabledReason={active ? 'Deactivate the access key first.' : undefined}
              title="Delete access key?"
              commands={[command('DeleteAccessKey', { UserName: user, AccessKeyId })]}
              success={`Successfully deleted access key ${AccessKeyId}.`}
            >
              This deletes <b>{AccessKeyId}</b>. It cannot be undone.
            </ConfirmAction>
            <CreateAccessKey user={user} count={keys.data?.length ?? 0} />
          </>
        );
      }}
    />
  );
}

function CreateAccessKey({ user, count }: { user: string; count: number }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const create = useMutation({
    mutationFn: () => callIam('CreateAccessKey', { UserName: user }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: iamKey }),
    // The secret must not stay in memory after the dialog closes.
    gcTime: 0,
  });
  const key = create.data?.AccessKey;
  const close = () => {
    if (create.isPending) return;
    setOpen(false);
    create.reset();
  };
  const value = (text: string, what: string) => (
    <CopyToClipboard
      variant="inline"
      textToCopy={text}
      textToDisplay={text}
      copyButtonAriaLabel={`Copy ${what}`}
      copySuccessText="Copied"
      copyErrorText="Could not be copied"
    />
  );

  return (
    <>
      <Button
        variant="primary"
        disabled={count >= 2}
        disabledReason={count >= 2 ? 'A user can have at most two access keys.' : undefined}
        onClick={() => setOpen(true)}
      >
        Create access key
      </Button>
      <Modal
        visible={open}
        onDismiss={close}
        closeAriaLabel="Close"
        header={key ? 'Retrieve access key' : 'Create access key?'}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              {key ? (
                <Button variant="primary" onClick={close}>
                  Done
                </Button>
              ) : (
                <>
                  <Button variant="link" disabled={create.isPending} onClick={close}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={create.isPending}
                    onClick={() => create.mutate()}
                  >
                    Create access key
                  </Button>
                </>
              )}
            </SpaceBetween>
          </Box>
        }
      >
        {open && (
          <SpaceBetween size="m">
            {create.isError && (
              <ErrorAlert header="The access key could not be created" error={create.error} />
            )}
            {key ? (
              <>
                <Alert type="warning">
                  This is the only time the secret access key is shown. Copy it now.
                </Alert>
                <KeyValuePairs
                  items={[
                    { label: 'Access key ID', value: value(key.AccessKeyId, 'access key ID') },
                    {
                      label: 'Secret access key',
                      value: value(key.SecretAccessKey, 'secret access key'),
                    },
                  ]}
                />
              </>
            ) : (
              <>
                <div>
                  The key works only with the emulator. It signs requests as <b>{user}</b>.
                </div>
                <CliCommand
                  service="iam"
                  region={iamRegion}
                  commands={[command('CreateAccessKey', { UserName: user })]}
                />
              </>
            )}
          </SpaceBetween>
        )}
      </Modal>
    </>
  );
}
