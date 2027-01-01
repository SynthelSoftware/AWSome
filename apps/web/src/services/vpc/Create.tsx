import type { Ec2Outputs, Vpc } from '@awsome/shared';
import FormField from '@cloudscape-design/components/form-field';
import RadioGroup from '@cloudscape-design/components/radio-group';
import Select from '@cloudscape-design/components/select';
import SpaceBetween from '@cloudscape-design/components/space-between';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { command, pathOf, useEc2, useResource, type Resource } from './ec2.ts';
import { AllocateAddress } from './Lists.tsx';
import { Pick, Stack, TextField, Tenancy, useNameAndTags, VpcForm } from './parts.tsx';
import { VpcAndMore } from './VpcAndMore.tsx';

/** The VPC to start with, when the page was opened from one. */
function useVpcChoice() {
  const from = useSearchParams()[0].get('vpc') ?? '';
  const [vpcId, setVpcId] = useState(from);
  return { vpcId, setVpcId, from };
}
const back = (path: string, tab: string, vpcId: string) =>
  vpcId ? `${pathOf('vpc', vpcId)}?tab=${tab}` : `/vpc/${path}`;
const blocks = (vpc: Vpc) =>
  vpc.CidrBlockAssociationSet?.map(({ CidrBlock }) => CidrBlock).join(', ') || vpc.CidrBlock;

export function CreateVpc() {
  const [more, setMore] = useState(false);
  const choice = (
    <FormField label="Resources to create">
      <RadioGroup
        value={more ? 'more' : 'only'}
        onChange={({ detail }) => setMore(detail.value === 'more')}
        items={[
          { value: 'only', label: 'VPC only' },
          {
            value: 'more',
            label: 'VPC and more',
            description: 'Also creates subnets, route tables and gateways.',
          },
        ]}
      />
    </FormField>
  );
  return more ? <VpcAndMore choice={choice} /> : <VpcOnly choice={choice} />;
}

function VpcOnly({ choice }: { choice: ReactNode }) {
  const [cidr, setCidr] = useState('');
  const [tenancy, setTenancy] = useState<'default' | 'dedicated'>('default');
  const tags = useNameAndTags('vpc');
  return (
    <VpcForm
      title="Create VPC"
      submitText="Create VPC"
      commands={[
        command('CreateVpc', {
          CidrBlock: cidr,
          InstanceTenancy: tenancy,
          ...tags.input,
        }),
      ]}
      success="Successfully created the VPC."
      returnTo="/vpc/vpcs"
      resultPath={(result) => pathOf('vpc', (result as Ec2Outputs['CreateVpc']).Vpc.VpcId)}
    >
      {(error, field) => (
        <Stack>
          {choice}
          {tags.nameField}
          <TextField
            title="IPv4 CIDR"
            value={cidr}
            onChange={setCidr}
            placeholder="10.0.0.0/16"
            constraint="The size must be between /16 and /28. You cannot change it later."
            error={field === 'CidrBlock' ? error : undefined}
          />
          <Tenancy value={tenancy} onChange={setTenancy} />
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}

export function CreateSubnet() {
  const { vpcId, setVpcId, from } = useVpcChoice();
  const [cidr, setCidr] = useState('');
  const [zone, setZone] = useState('');
  const tags = useNameAndTags('subnet');
  const zones = useEc2('DescribeAvailabilityZones', {});
  const options = [
    { value: '', label: 'No preference' },
    ...(zones.data?.AvailabilityZones ?? []).map(({ ZoneName }) => ({
      value: ZoneName,
      label: ZoneName,
    })),
  ];
  return (
    <VpcForm
      title="Create subnet"
      submitText="Create subnet"
      commands={[
        command('CreateSubnet', {
          VpcId: vpcId,
          CidrBlock: cidr,
          ...(zone && { AvailabilityZone: zone }),
          ...tags.input,
        }),
      ]}
      success="Successfully created the subnet."
      returnTo={back('subnets', 'subnets', from)}
    >
      {(error, field) => (
        <Stack>
          <Pick
            kind="vpc"
            value={vpcId}
            onChange={setVpcId}
            detail={blocks}
            error={field === 'VpcId' ? error : undefined}
          />
          {tags.nameField}
          <FormField label="Availability Zone" errorText={zones.error?.message}>
            <Select
              options={options}
              selectedOption={options.find(({ value }) => value === zone)!}
              onChange={({ detail }) => setZone(detail.selectedOption.value!)}
            />
          </FormField>
          <TextField
            title="IPv4 subnet CIDR block"
            value={cidr}
            onChange={setCidr}
            placeholder="10.0.1.0/24"
            description={vpcId && <VpcRange id={vpcId} />}
            constraint="Must lie within the VPC and not overlap another subnet. AWS keeps five addresses for itself."
            error={field === 'CidrBlock' ? error : undefined}
          />
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}
function VpcRange({ id }: { id: string }) {
  const { data } = useResource('vpc', id);
  return data ? `The VPC has ${blocks(data)}.` : null;
}

interface InVpcProps {
  title: string;
  submitText: string;
  description?: string;
  operation: 'CreateRouteTable' | 'CreateNetworkAcl';
  type: 'route-table' | 'network-acl';
  tab: string;
  success: string;
  path: (result: unknown) => string;
}
/** Route tables and network ACLs need only a VPC and tags. */
function CreateInVpc(props: InVpcProps) {
  const { vpcId, setVpcId, from } = useVpcChoice();
  const tags = useNameAndTags(props.type);
  return (
    <VpcForm
      title={props.title}
      submitText={props.submitText}
      {...(props.description && { description: props.description })}
      commands={[command(props.operation, { VpcId: vpcId, ...tags.input } as never)]}
      success={props.success}
      returnTo={back(props.tab, props.tab, from)}
      resultPath={props.path}
    >
      {(error, field) => (
        <Stack>
          {tags.nameField}
          <Pick
            kind="vpc"
            value={vpcId}
            onChange={setVpcId}
            detail={blocks}
            error={field === 'VpcId' ? error : undefined}
          />
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}
export const CreateRouteTable = () => (
  <CreateInVpc
    title="Create route table"
    submitText="Create route table"
    description="Add routes and subnets after creating it."
    operation="CreateRouteTable"
    type="route-table"
    tab="route-tables"
    success="Successfully created the route table."
    path={(result) =>
      pathOf('routeTable', (result as Ec2Outputs['CreateRouteTable']).RouteTable.RouteTableId)
    }
  />
);
export const CreateNetworkAcl = () => (
  <CreateInVpc
    title="Create network ACL"
    submitText="Create network ACL"
    description="A new network ACL denies all traffic until you add rules."
    operation="CreateNetworkAcl"
    type="network-acl"
    tab="network-acls"
    success="Successfully created the network ACL."
    path={(result) =>
      pathOf('networkAcl', (result as Ec2Outputs['CreateNetworkAcl']).NetworkAcl.NetworkAclId)
    }
  />
);

export function CreateInternetGateway() {
  const tags = useNameAndTags('internet-gateway');
  return (
    <VpcForm
      title="Create internet gateway"
      description="Attach it to a VPC after creating it."
      submitText="Create internet gateway"
      commands={[command('CreateInternetGateway', tags.input)]}
      success="Successfully created the internet gateway."
      returnTo="/vpc/internet-gateways"
      resultPath={(result) =>
        pathOf(
          'internetGateway',
          (result as Ec2Outputs['CreateInternetGateway']).InternetGateway.InternetGatewayId,
        )
      }
    >
      {(error) => (
        <Stack>
          {tags.nameField}
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}

export function CreateNatGateway() {
  const from = useSearchParams()[0].get('vpc') ?? '';
  const [subnet, setSubnet] = useState('');
  const [type, setType] = useState<'public' | 'private'>('public');
  const [address, setAddress] = useState('');
  const tags = useNameAndTags('natgateway');
  return (
    <VpcForm
      title="Create NAT gateway"
      submitText="Create NAT gateway"
      commands={[
        command('CreateNatGateway', {
          SubnetId: subnet,
          ConnectivityType: type,
          ...(type === 'public' && address && { AllocationId: address }),
          ...tags.input,
        }),
      ]}
      success="Successfully created the NAT gateway."
      returnTo={back('nat-gateways', 'nat-gateways', from)}
      resultPath={(result) =>
        pathOf('natGateway', (result as Ec2Outputs['CreateNatGateway']).NatGateway.NatGatewayId)
      }
    >
      {(error, field) => (
        <Stack>
          {tags.nameField}
          <Pick
            kind="subnet"
            value={subnet}
            onChange={setSubnet}
            description="A public NAT gateway needs a subnet with a route to an internet gateway."
            detail={(item: Resource<'subnet'>) => `${item.CidrBlock}, ${item.AvailabilityZone}`}
            {...(from && { filter: ['vpc-id', from] as [string, string] })}
            error={field === 'SubnetId' ? error : undefined}
          />
          <FormField label="Connectivity type">
            <RadioGroup
              value={type}
              onChange={({ detail }) => setType(detail.value as 'public')}
              items={[
                { value: 'public', label: 'Public' },
                { value: 'private', label: 'Private' },
              ]}
            />
          </FormField>
          {type === 'public' && (
            <SpaceBetween size="xs">
              <Pick
                kind="address"
                value={address}
                onChange={setAddress}
                title="Elastic IP address"
                accept={(item: Resource<'address'>) => !item.AssociationId}
                detail={(item: Resource<'address'>) => item.PublicIp}
                error={field === undefined ? error : undefined}
              />
              <AllocateAddress onDone={setAddress} />
            </SpaceBetween>
          )}
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}

export function CreateSecurityGroup() {
  const { vpcId, setVpcId, from } = useVpcChoice();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const tags = useNameAndTags('security-group');
  return (
    <VpcForm
      title="Create security group"
      description="A new group allows all outbound traffic and no inbound traffic. Add rules after creating it."
      submitText="Create security group"
      commands={[
        command('CreateSecurityGroup', {
          GroupName: name,
          Description: description,
          VpcId: vpcId,
          ...tags.input,
        }),
      ]}
      success="Successfully created the security group."
      returnTo={back('security-groups', 'security-groups', from)}
      resultPath={(result) =>
        pathOf('securityGroup', (result as Ec2Outputs['CreateSecurityGroup']).GroupId)
      }
    >
      {(error, field) => (
        <Stack>
          <TextField
            title="Security group name"
            value={name}
            onChange={setName}
            constraint="You cannot change the name later."
            error={field === 'GroupName' ? error : undefined}
          />
          <TextField
            title="Description"
            value={description}
            onChange={setDescription}
            constraint="You cannot change the description later."
            error={field === 'Description' ? error : undefined}
          />
          <Pick
            kind="vpc"
            value={vpcId}
            onChange={setVpcId}
            detail={blocks}
            error={field === 'VpcId' ? error : undefined}
          />
          {tags.tagsField(error !== undefined)}
        </Stack>
      )}
    </VpcForm>
  );
}
