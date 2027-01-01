import { ec2Tags, type Tag } from '@awsome/shared';
import Checkbox from '@cloudscape-design/components/checkbox';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import { useState } from 'react';
import { useParams } from 'react-router';
import type { Command } from '../../commands.ts';
import { Load } from '../../Load.tsx';
import { TagEditor } from '../../TagEditor.tsx';
import { command, kinds, pathOf, useEc2, useInVpc, useResource, type Kind } from './ec2.ts';
import { Pick, Stack, TextField, VpcForm } from './parts.tsx';

const nothing = 'Nothing has changed.';

export function EditDns() {
  const VpcId = useParams().id!;
  const support = useEc2('DescribeVpcAttribute', { VpcId, Attribute: 'enableDnsSupport' });
  const names = useEc2('DescribeVpcAttribute', { VpcId, Attribute: 'enableDnsHostnames' });
  return (
    <Load query={support} what="DNS settings" fresh>
      {({ EnableDnsSupport }) => (
        <Load query={names} what="DNS settings" fresh>
          {({ EnableDnsHostnames }) => (
            <DnsForm
              VpcId={VpcId}
              support={EnableDnsSupport?.Value ?? false}
              names={EnableDnsHostnames?.Value ?? false}
            />
          )}
        </Load>
      )}
    </Load>
  );
}
function DnsForm(before: { VpcId: string; support: boolean; names: boolean }) {
  const { VpcId } = before;
  const [support, setSupport] = useState(before.support);
  const [names, setNames] = useState(before.names);
  const commands: Command[] = [];
  if (support !== before.support) {
    commands.push(command('ModifyVpcAttribute', { VpcId, EnableDnsSupport: { Value: support } }));
  }
  if (names !== before.names) {
    commands.push(command('ModifyVpcAttribute', { VpcId, EnableDnsHostnames: { Value: names } }));
  }
  return (
    <VpcForm
      title="Edit DNS settings"
      description={`For VPC ${VpcId}`}
      commands={commands.length ? commands : nothing}
      success="Successfully edited DNS settings."
      returnTo={pathOf('vpc', VpcId)}
    >
      {(error) => (
        <FormField label="DNS settings" errorText={error}>
          <Checkbox
            checked={support}
            onChange={({ detail }) => setSupport(detail.checked)}
            description="Instances can look up names through the DNS server AWS provides."
          >
            Enable DNS resolution
          </Checkbox>
          <Checkbox
            checked={names}
            onChange={({ detail }) => setNames(detail.checked)}
            description="Instances with a public address also get a public name."
          >
            Enable DNS hostnames
          </Checkbox>
        </FormField>
      )}
    </VpcForm>
  );
}

export function EditSubnet() {
  const id = useParams().id!;
  return (
    <Load query={useResource('subnet', id)} what="subnet" fresh>
      {(subnet) => <SubnetForm id={id} current={subnet?.MapPublicIpOnLaunch ?? false} />}
    </Load>
  );
}
function SubnetForm({ id, current }: { id: string; current: boolean }) {
  const [assign, setAssign] = useState(current);
  return (
    <VpcForm
      title="Edit subnet settings"
      description={`For subnet ${id}`}
      commands={
        assign === current
          ? nothing
          : [
              command('ModifySubnetAttribute', {
                SubnetId: id,
                MapPublicIpOnLaunch: { Value: assign },
              }),
            ]
      }
      success="Successfully edited subnet settings."
      returnTo={pathOf('subnet', id)}
    >
      {(error) => (
        <FormField label="Auto-assign IP settings" errorText={error}>
          <Checkbox
            checked={assign}
            onChange={({ detail }) => setAssign(detail.checked)}
            description="New instances in this subnet get a public IPv4 address."
          >
            Enable auto-assign public IPv4 address
          </Checkbox>
        </FormField>
      )}
    </VpcForm>
  );
}

/** Chooses the route table of a subnet. */
export function SubnetRouteTable() {
  const id = useParams().id!;
  return (
    <Load query={useResource('subnet', id)} what="subnet">
      {(subnet) =>
        subnet ? <LoadTables id={id} vpcId={subnet.VpcId} /> : 'This subnet does not exist.'
      }
    </Load>
  );
}
function LoadTables({ id, vpcId }: { id: string; vpcId: string }) {
  return (
    <Load query={useInVpc('routeTable', vpcId)} what="route tables" fresh>
      {(tables) => {
        const links = tables.flatMap((table) => table.Associations ?? []);
        const main = tables.find((table) => table.Associations?.some(({ Main }) => Main));
        return (
          <SubnetTableForm
            id={id}
            vpcId={vpcId}
            main={main?.Id}
            link={links.find(({ SubnetId }) => SubnetId === id)?.RouteTableAssociationId}
            current={
              tables.find((table) => table.Associations?.some(({ SubnetId }) => SubnetId === id))
                ?.Id
            }
          />
        );
      }}
    </Load>
  );
}
interface SubnetTableProps {
  id: string;
  vpcId: string;
  main: string | undefined;
  /** The subnet's own association, which it lacks while it uses the main table. */
  link: string | undefined;
  current: string | undefined;
}
function SubnetTableForm({ id, vpcId, main, link, current }: SubnetTableProps) {
  const [mode, setMode] = useState(current ? 'own' : 'main');
  const [table, setTable] = useState(current ?? '');
  const wanted = mode === 'main' ? undefined : table;
  // ReplaceRouteTableAssociation would be one step, but the emulator lacks it.
  const commands = [
    ...(link ? [command('DisassociateRouteTable', { AssociationId: link })] : []),
    ...(wanted === undefined
      ? []
      : [command('AssociateRouteTable', { RouteTableId: wanted, SubnetId: id })]),
  ];
  return (
    <VpcForm
      title="Edit route table association"
      description={`For subnet ${id}`}
      commands={wanted === current ? nothing : commands}
      success="Successfully edited the route table association."
      returnTo={pathOf('subnet', id)}
    >
      {(error) => (
        <Stack>
          <FormField
            label="Route table association"
            errorText={mode === 'main' || error === nothing ? error : undefined}
          >
            <RadioGroup
              value={mode}
              onChange={({ detail }) => setMode(detail.value)}
              items={[
                {
                  value: 'main',
                  label: 'Main route table',
                  description: `Follows the VPC, which now uses ${main ?? 'none'}.`,
                },
                { value: 'own', label: 'Another route table' },
              ]}
            />
          </FormField>
          {mode === 'own' && (
            <Pick
              kind="routeTable"
              value={table}
              onChange={setTable}
              filter={['vpc-id', vpcId]}
              error={error === nothing ? undefined : error}
            />
          )}
        </Stack>
      )}
    </VpcForm>
  );
}

/** Chooses the network ACL of a subnet, which always has exactly one. */
export function SubnetAcl() {
  const id = useParams().id!;
  return (
    <Load query={useResource('subnet', id)} what="subnet">
      {(subnet) =>
        subnet ? <LoadAcls id={id} vpcId={subnet.VpcId} /> : 'This subnet does not exist.'
      }
    </Load>
  );
}
function LoadAcls({ id, vpcId }: { id: string; vpcId: string }) {
  return (
    <Load query={useInVpc('networkAcl', vpcId)} what="network ACLs" fresh>
      {(acls) => {
        const current = acls.find((acl) => acl.Associations?.some((a) => a.SubnetId === id));
        const link = current?.Associations?.find((a) => a.SubnetId === id);
        return (
          <SubnetAclForm
            id={id}
            vpcId={vpcId}
            current={current?.Id ?? ''}
            link={link?.NetworkAclAssociationId ?? ''}
          />
        );
      }}
    </Load>
  );
}
function SubnetAclForm(props: { id: string; vpcId: string; current: string; link: string }) {
  const { id, vpcId, current, link } = props;
  const [acl, setAcl] = useState(current);
  return (
    <VpcForm
      title="Edit network ACL association"
      description={`For subnet ${id}`}
      commands={
        acl === current
          ? nothing
          : [command('ReplaceNetworkAclAssociation', { AssociationId: link, NetworkAclId: acl })]
      }
      success="Successfully edited the network ACL association."
      returnTo={pathOf('subnet', id)}
    >
      {(error) => (
        <Pick
          kind="networkAcl"
          value={acl}
          onChange={setAcl}
          filter={['vpc-id', vpcId]}
          error={error}
        />
      )}
    </VpcForm>
  );
}

export function AddRoute() {
  const id = useParams().id!;
  const table = useResource('routeTable', id);
  const [cidr, setCidr] = useState('');
  const [type, setType] = useState<'internetGateway' | 'natGateway'>('internetGateway');
  const [target, setTarget] = useState('');
  return (
    <VpcForm
      title="Add route"
      description={`For route table ${id}`}
      submitText="Add route"
      commands={
        target
          ? [
              command('CreateRoute', {
                RouteTableId: id,
                DestinationCidrBlock: cidr,
                [type === 'natGateway' ? 'NatGatewayId' : 'GatewayId']: target,
              }),
            ]
          : 'Choose a target.'
      }
      success="Successfully added the route."
      returnTo={pathOf('routeTable', id)}
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Destination"
            value={cidr}
            onChange={setCidr}
            placeholder="0.0.0.0/0"
            constraint="0.0.0.0/0 means every address without a more specific route."
            error={field === 'DestinationCidrBlock' ? error : undefined}
          />
          <FormField label="Target type">
            <RadioGroup
              value={type}
              onChange={({ detail }) => {
                setType(detail.value as 'natGateway');
                setTarget('');
              }}
              items={[
                { value: 'internetGateway', label: 'Internet gateway' },
                { value: 'natGateway', label: 'NAT gateway' },
              ]}
            />
          </FormField>
          {table.data && (
            <Pick
              key={type}
              kind={type}
              title="Target"
              value={target}
              onChange={setTarget}
              filter={[kinds[type].vpcFilter, table.data.VpcId]}
              error={field === undefined ? error : undefined}
            />
          )}
        </Stack>
      )}
    </VpcForm>
  );
}

export function AttachGateway() {
  const id = useParams().id!;
  const [vpcId, setVpcId] = useState('');
  return (
    <VpcForm
      title="Attach to VPC"
      description={`A VPC can have one internet gateway. This attaches ${id}.`}
      submitText="Attach internet gateway"
      commands={[command('AttachInternetGateway', { InternetGatewayId: id, VpcId: vpcId })]}
      success="Successfully attached the internet gateway."
      returnTo={pathOf('internetGateway', id)}
    >
      {(error) => <Pick kind="vpc" value={vpcId} onChange={setVpcId} error={error} />}
    </VpcForm>
  );
}

function EditTags({ kind }: { kind: Kind }) {
  const id = useParams().id!;
  return (
    <Load query={useResource(kind, id)} what="tags" fresh>
      {(resource) => <TagsForm kind={kind} id={id} current={resource?.Tags ?? []} />}
    </Load>
  );
}
function TagsForm({ kind, id, current }: { kind: Kind; id: string; current: Tag[] }) {
  const [tags, setTags] = useState(current);
  const invalid = ec2Tags.safeParse(tags).error?.issues[0]?.message;
  const Resources = [id];
  const removed = current.filter(({ Key }) => !tags.some((tag) => tag.Key === Key));
  const changed = tags.filter(
    (tag) => !current.some((old) => old.Key === tag.Key && old.Value === tag.Value),
  );
  // Removing first keeps the total within the limit of 50.
  const commands = [
    ...(removed.length
      ? [command('DeleteTags', { Resources, Tags: removed.map(({ Key }) => ({ Key })) })]
      : []),
    ...(changed.length ? [command('CreateTags', { Resources, Tags: changed })] : []),
  ];
  return (
    <VpcForm
      title="Edit tags"
      description={`For ${kinds[kind].singular} ${id}. The tag "Name" is the name in lists.`}
      commands={invalid ?? (commands.length ? commands : nothing)}
      success="Successfully edited tags."
      returnTo={`${pathOf(kind, id)}?tab=tags`}
    >
      {(error) => (
        <FormField label="Tags" errorText={error} stretch>
          <TagEditor tags={tags} limit={50} onChange={setTags} />
        </FormField>
      )}
    </VpcForm>
  );
}
export const VpcTags = () => <EditTags kind="vpc" />;
export const SubnetTags = () => <EditTags kind="subnet" />;
export const RouteTableTags = () => <EditTags kind="routeTable" />;
export const InternetGatewayTags = () => <EditTags kind="internetGateway" />;
export const NatGatewayTags = () => <EditTags kind="natGateway" />;
export const SecurityGroupTags = () => <EditTags kind="securityGroup" />;
export const NetworkAclTags = () => <EditTags kind="networkAcl" />;
