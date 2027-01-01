import { ActionsMenu, type Action } from '../../ActionsMenu.tsx';
import { command, kinds, label, pathOf, whyNotDelete, type Kind, type Resource } from './ec2.ts';
import { DeleteResource, VpcAction } from './parts.tsx';

interface Props<K extends Kind> {
  kind: K;
  items: Resource<K>[];
  onDeleted?: () => void | Promise<void>;
}

/** What the "Actions" menu of a list and of a single resource offers. */
export function ResourceActions<K extends Kind>({ kind, items, onDeleted }: Props<K>) {
  const one = items.length === 1 ? items[0]! : undefined;
  const page = (text: string, path: string): Action => ({
    text,
    disabled: !one,
    href: one ? `${pathOf(kind, one.Id)}/${path}` : '',
  });
  return (
    <ActionsMenu
      disabled={!items.length}
      actions={[
        ...(pages[kind] ?? []).map(([text, path]) => page(text, path)),
        ...(kind === 'internetGateway'
          ? attachment(one as Resource<'internetGateway'> | undefined)
          : []),
        ...(kind === 'volume' ? volumeActions(one as Resource<'volume'> | undefined) : []),
        ...(kind === 'instance' ? instanceActions(one as Resource<'instance'> | undefined) : []),
        ...(kind === 'image'
          ? imageActions(items as unknown as Resource<'image'>[], onDeleted)
          : []),
        ...(kind === 'image' && !isOwn(one as Resource<'image'> | undefined)
          ? []
          : [page('Manage tags', 'tags')]),
        ...(kind === 'image' || kind === 'instance'
          ? []
          : [
              {
                text: `Delete ${kinds[kind].singular}`,
                disabledReason: items.map((item) => whyNotDelete(kind, item)).find(Boolean),
                dialog: (onClose) => (
                  <DeleteResource
                    kind={kind}
                    items={items}
                    onClose={onClose}
                    {...(onDeleted && { onDone: onDeleted })}
                  />
                ),
              } satisfies Action,
            ]),
      ]}
    />
  );
}

const rules: [string, string][] = [
  ['Edit inbound rules', 'edit-rules?side=inbound'],
  ['Edit outbound rules', 'edit-rules?side=outbound'],
];
const pages: Partial<Record<Kind, [text: string, path: string][]>> = {
  vpc: [['Edit VPC settings', 'dns']],
  subnet: [
    ['Edit subnet settings', 'edit'],
    ['Edit route table association', 'route-table'],
    ['Edit network ACL association', 'network-acl'],
  ],
  routeTable: [['Edit routes', 'edit-routes']],
  securityGroup: rules,
  networkAcl: rules,
  snapshot: [['Create volume from snapshot', 'create-volume']],
};

const isOwn = (image: Resource<'image'> | undefined) =>
  image !== undefined && !image.ImageOwnerAlias;

function instanceActions(instance: Resource<'instance'> | undefined): Action[] {
  const state = instance?.State.Name;
  const gone = state === 'terminated' || state === 'shutting-down';
  const page = (text: string, path: string, disabledReason?: string): Action => ({
    text,
    disabled: !instance,
    disabledReason: gone ? 'The instance is terminated.' : disabledReason,
    href: instance ? `${pathOf('instance', instance.Id)}/${path}` : '',
  });
  return [
    page(
      'Change instance type',
      'type',
      instance && state !== 'stopped' ? 'Stop the instance first.' : undefined,
    ),
    page('Change security groups', 'security-groups'),
    page('Create image', 'create-image'),
  ];
}

function volumeActions(volume: Resource<'volume'> | undefined): Action[] {
  const used = volume?.State === 'in-use';
  const page = (text: string, path: string): Action => ({
    text,
    disabled: !volume,
    href: volume ? `${pathOf('volume', volume.Id)}/${path}` : '',
  });
  return [
    page('Modify volume', 'modify'),
    page('Create snapshot', 'create-snapshot'),
    {
      ...page('Attach volume', 'attach'),
      disabledReason: used ? 'The volume is already attached.' : undefined,
    },
    {
      text: 'Detach volume',
      disabled: !used,
      dialog: (onClose) => (
        <VpcAction
          button="Detach volume"
          onClose={onClose}
          title="Detach volume?"
          commands={volume ? [command('DetachVolume', { VolumeId: volume.Id })] : []}
          success="Successfully detached the volume."
        >
          Unmount <b>{volume?.Id}</b> in the instance first. Otherwise data that is still being
          written can be lost.
        </VpcAction>
      ),
    },
  ];
}

function imageActions(
  images: Resource<'image'>[],
  onDeleted: (() => void | Promise<void>) | undefined,
): Action[] {
  const one = images.length === 1 ? images[0] : undefined;
  return [
    {
      text: 'Launch instance from AMI',
      disabled: !one,
      href: one ? `/ec2/launch-instance?ami=${one.Id}` : '',
    },
    {
      text: 'Deregister AMI',
      disabledReason: images.every(isOwn) ? undefined : 'You can deregister only your own AMIs.',
      dialog: (onClose) => (
        <VpcAction
          button="Deregister AMI"
          onClose={onClose}
          title="Deregister AMI?"
          commands={images.map(({ Id }) => command('DeregisterImage', { ImageId: Id }))}
          success="Successfully deregistered."
          onDone={() => onDeleted?.()}
        >
          New instances can no longer be launched from{' '}
          <b>{images.map(({ Id }) => Id).join(', ')}</b>. Running instances and the snapshots of the
          AMI stay.
        </VpcAction>
      ),
    },
  ];
}

/** Starting, stopping and ending instances. AWS offers each only in some states. */
export function InstanceState({ items }: { items: Resource<'instance'>[] }) {
  const InstanceIds = items.map(({ Id }) => Id);
  const names = items.map(label).join(', ');
  const change = (
    text: string,
    from: RegExp,
    operation: 'StartInstances' | 'StopInstances' | 'RebootInstances' | 'TerminateInstances',
    done: string,
    warning: string,
  ): Action => ({
    text: `${text} instance`,
    disabled: !items.every(({ State }) => from.test(State.Name)),
    dialog: (onClose) => (
      <VpcAction
        button={text}
        onClose={onClose}
        title={`${text} ${items.length === 1 ? 'instance' : `${items.length} instances`}?`}
        commands={[command(operation, { InstanceIds })]}
        success={`Successfully ${done} ${names}.`}
      >
        <b>{names}</b>. {warning}
      </VpcAction>
    ),
  });
  return (
    <ActionsMenu
      label="Instance state"
      disabled={!items.length}
      actions={[
        change(
          'Start',
          /^stopped$/,
          'StartInstances',
          'started',
          'It may get a new public IP address.',
        ),
        change(
          'Stop',
          /^running$/,
          'StopInstances',
          'asked to stop',
          'Data in memory is lost. Its volumes stay.',
        ),
        change(
          'Reboot',
          /^running$/,
          'RebootInstances',
          'asked to reboot',
          'It keeps its IP addresses and volumes.',
        ),
        change(
          'Terminate',
          /^(running|stopped|pending)$/,
          'TerminateInstances',
          'asked to terminate',
          'This cannot be undone. Volumes that are set to be deleted with the instance are deleted.',
        ),
      ]}
    />
  );
}

function attachment(gateway: Resource<'internetGateway'> | undefined): Action[] {
  const VpcId = gateway?.Attachments?.[0]?.VpcId;
  return [
    {
      text: 'Attach to VPC',
      disabled: !gateway,
      disabledReason: VpcId && 'It is already attached to a VPC.',
      href: gateway ? `${pathOf('internetGateway', gateway.Id)}/attach` : '',
    },
    {
      text: 'Detach from VPC',
      disabled: !VpcId,
      dialog: (onClose) => (
        <VpcAction
          button="Detach internet gateway"
          onClose={onClose}
          title="Detach internet gateway?"
          commands={
            gateway && VpcId
              ? [command('DetachInternetGateway', { InternetGatewayId: gateway.Id, VpcId })]
              : []
          }
          success="Successfully detached the internet gateway."
        >
          <b>{VpcId}</b> loses its connection to the internet.
        </VpcAction>
      ),
    },
  ];
}
