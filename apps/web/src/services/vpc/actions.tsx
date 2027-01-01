import { ActionsMenu, type Action } from '../../ActionsMenu.tsx';
import { command, kinds, pathOf, whyNotDelete, type Kind, type Resource } from './ec2.ts';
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
        page('Manage tags', 'tags'),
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
        },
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
};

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
